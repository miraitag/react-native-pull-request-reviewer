/**
 * Flujo principal: URL → commit → clon → escáner → contexto → IA → SQLite.
 * Responde de inmediato con la revisión en estado "scanning"; la web hace
 * polling de los pasos mientras corre en segundo plano.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { parseCommitUrl, type CreateReviewRequest } from "@rnr/shared";
import type {
  CommitDomainModel,
  ReviewDomainModel,
} from "../domain/model/review.domain-model.ts";
import { initialSteps, repoKey } from "../domain/model/review.domain-model.ts";
import {
  suppressionKey,
  type FindingDomainModel,
  type ScanHitDomainModel,
} from "../domain/model/finding.domain-model.ts";
import type { AppDeps } from "./deps.ts";
import { AiEnrichmentService } from "./ai-enrichment.service.ts";
import { FileCache, buildContext } from "./context-builder.ts";
import { compactProfile } from "./ai-prompt.ts";
import { writeHandoffPacket } from "./handoff.use-case.ts";
import { autofix } from "./rule-autofix.ts";
import { anchorHit } from "./hit-anchor.ts";

import { StageError, StepTracker } from "./step-tracker.ts";
import { errorHint } from "./step-errors.ts";
export class InvalidCommitUrlError extends Error {}
export class InvalidReviewRequestError extends Error {}

export class CreateReviewUseCase {
  constructor(private readonly deps: AppDeps) {}

  execute(req: CreateReviewRequest): ReviewDomainModel {
    const ref = this.deps.settings.useMock
      ? (parseCommitUrl(req.commitUrl) ?? {
          commitId: "a3f9c21",
          host: null,
          project: "MOVMX",
          pullRequestId: null,
          repo: "user-recovery",
        })
      : parseCommitUrl(req.commitUrl);
    if (!ref)
      throw new InvalidCommitUrlError(
        "La URL no parece un pull request ni un commit de Bitbucket (…/projects/KEY/repos/repo/pull-requests/<n> o …/commits/<hash>).",
      );
    const available = this.deps.rules.skills();
    const skills = req.skills ?? available.map((s) => s.skill);
    const unknown = skills.filter((s) => !available.some((a) => a.skill === s));
    if (unknown.length || !skills.length)
      throw new InvalidReviewRequestError(
        skills.length
          ? `Skills desconocidas: ${unknown.join(", ")}. Disponibles: ${available.map((s) => s.skill).join(", ") || "ninguna (revisa SKILLS_DIR)"}.`
          : "No hay skills en SKILLS_DIR para analizar.",
      );
    const isPr = ref.commitId === null;
    const label = isPr ? `PR #${ref.pullRequestId}` : ref.commitId!.slice(0, 7);
    const baseline =
      isPr && req.incremental
        ? this.findBaseline(ref.project, ref.repo, ref.pullRequestId)
        : null;

    const review: ReviewDomainModel = {
      aiMode: this.deps.settings.aiMode,
      baseline: baseline
        ? {
            commitId: baseline.commit.commitId,
            inherited: 0,
            reviewId: baseline.id,
          }
        : null,
      commit: {
        author: "",
        changes: [],
        commitId: ref.commitId ?? "",
        kind: isPr ? "pull-request" : "commit",
        message: "",
        parentId: null,
        project: ref.project,
        pullRequestId: ref.pullRequestId,
        repo: ref.repo,
        shortId: label,
        timestamp: Date.now(),
        webUrl: req.commitUrl,
      },
      context: {
        estimatedTokens: 0,
        falsePositives: 0,
        rulesLoaded: 0,
        rulesTotal: this.deps.rules.skills().reduce((n, s) => n + s.rules, 0),
        snippets: 0,
      },
      coverage: req.coverage,
      createdAt: new Date().toISOString(),
      error: null,
      id: `${isPr ? `pr${ref.pullRequestId}` : ref.commitId!.slice(0, 7)}-${randomBytes(3).toString("hex")}`,
      scope: req.scope,
      mock: this.deps.settings.useMock,
      serverVersion: null,
      skillVersions: Object.fromEntries(
        available
          .filter((s) => skills.includes(s.skill))
          .map((s) => [s.skill, s.version]),
      ),
      skills,
      status: "scanning",
      steps: initialSteps(),
    };
    this.deps.repo.saveReview(review);
    const tracker = new StepTracker(review, () =>
      this.deps.repo.saveReview(review),
    );
    void this.run(review, ref, tracker).catch((e: Error) => {
      if (e instanceof StageError) {
        tracker.skipPending(e.step);
        review.error = `${e.step.label}: ${e.message}`;
      } else {
        review.error = e.message;
      }
      review.status = "error";
      this.deps.repo.saveReview(review);
    });
    return review;
  }

  /** Última revisión terminada del mismo PR (punto de partida incremental). */
  private findBaseline(
    project: string,
    repoSlug: string,
    pullRequestId: number | null,
  ): ReviewDomainModel | null {
    if (pullRequestId === null) return null;
    return (
      this.deps.repo
        .listReviews(500)
        .find(
          (r) =>
            r.commit.kind === "pull-request" &&
            r.commit.pullRequestId === pullRequestId &&
            r.commit.project.toUpperCase() === project.toUpperCase() &&
            r.commit.repo.toLowerCase() === repoSlug.toLowerCase() &&
            !!r.commit.commitId &&
            !!r.mock === this.deps.settings.useMock &&
            (r.status === "ready" ||
              r.status === "published" ||
              r.status === "completed" ||
              r.status === "awaiting_ai"),
        ) ?? null
    );
  }

  private async run(
    review: ReviewDomainModel,
    ref: {
      commitId: string | null;
      project: string;
      pullRequestId: number | null;
      repo: string;
    },
    t: StepTracker,
  ): Promise<void> {
    const { bitbucket, repo, rules, scanner, settings, workspace } = this.deps;

    const commit = await t.run("resolve", async () => {
      t.progress("resolve", 10, "Consultando la REST API de Bitbucket…");
      let pending = 2;
      const tick = () => t.progress("resolve", 10 + 85 * (1 - --pending / 2));
      const [c, serverVersion] = await Promise.all([
        bitbucket
          .getCommit(ref, review.baseline?.commitId ?? null)
          .then((x) => {
            t.log(
              "resolve",
              "info",
              x.kind === "pull-request"
                ? `PR #${x.pullRequestId} de ${x.author} (${x.branches?.from} → ${x.branches?.to}): ${x.changes.length} archivos en el diff, último commit ${x.shortId}`
                : `Commit ${x.shortId} de ${x.author}: ${x.changes.length} archivos en el diff`,
            );
            tick();
            return x;
          }),
        bitbucket.getServerVersion().then((v) => {
          t.log(
            "resolve",
            v ? "info" : "warn",
            v
              ? `Bitbucket ${v}`
              : "No se pudo leer la versión de Bitbucket (se asume compatible)",
          );
          tick();
          return v;
        }),
      ]);
      review.commit = c;
      review.serverVersion = serverVersion;
      if (c.pullRequestId !== null && c.kind !== "pull-request")
        t.log("resolve", "info", `Pull request asociado: #${c.pullRequestId}`);
      if (c.kind === "pull-request" && c.parentId)
        t.log(
          "resolve",
          "info",
          `Base del diff (merge base): ${c.parentId.slice(0, 7)}`,
        );
      if (review.baseline && !c.incremental) {
        t.log(
          "resolve",
          "warn",
          `No se pudo calcular el diff desde ${review.baseline.commitId.slice(0, 7)} (¿rebase o force push?): se revisa el PR completo.`,
        );
        review.baseline = null;
      } else if (review.baseline && c.incremental) {
        t.log(
          "resolve",
          "info",
          c.incremental.changes.length
            ? `Incremental desde la revisión ${review.baseline.reviewId} (${c.incremental.since.slice(0, 7)} → ${c.shortId}): ${c.incremental.changes.length} archivos con cambios nuevos`
            : `Sin commits nuevos desde la revisión ${review.baseline.reviewId}: se heredan sus hallazgos`,
        );
      }
      if (!c.changes.length)
        t.log(
          "resolve",
          "warn",
          `${c.kind === "pull-request" ? "El PR" : "El commit"} no tiene archivos en el diff.`,
        );
      const adds = c.changes.reduce((n, x) => n + x.additions, 0);
      const dels = c.changes.reduce((n, x) => n + x.deletions, 0);
      t.finish(
        "resolve",
        "done",
        `${c.changes.length} archivos · +${adds} −${dels}`,
      );
      return c;
    });

    const root = await t.run("sync", async () => {
      const dir = await workspace.prepare(commit, t.reporter("sync"));
      t.finish(
        "sync",
        "done",
        settings.useMock
          ? "fixtures/mock-commit/repo"
          : `Clon en ${commit.shortId}`,
      );
      return dir;
    });

    const inCommit = await t.run("scan", async () => {
      const inc = review.baseline ? commit.incremental : null;
      if (inc && !inc.changes.length) {
        t.finish("scan", "skipped", "Sin cambios nuevos que escanear");
        return [];
      }
      const base = settings.useMock ? null : (inc?.since ?? commit.parentId);
      t.log(
        "scan",
        "info",
        `Skills: ${review.skills.map((s) => `${s} ${review.skillVersions?.[s] ?? "(sin versión)"}`).join(" · ")}`,
      );
      const perSkill = review.skills.map(() => 0);
      const update = () =>
        t.progress(
          "scan",
          perSkill.reduce((a, b) => a + b, 0) / perSkill.length,
        );
      const results = await Promise.allSettled(
        review.skills.map((skill, i) =>
          scanner.scan({
            base,
            reporter: {
              log: (level, message) =>
                t.log("scan", level, `[${skill}] ${message}`),
              progress: (percent, label) => {
                perSkill[i] = percent;
                update();
                if (label) t.progress("scan", 0, `[${skill}] ${label}`);
              },
            },
            root,
            skill,
          }),
        ),
      );
      const failed = results.flatMap((r, i) =>
        r.status === "rejected"
          ? [`${review.skills[i]}: ${(r.reason as Error).message}`]
          : [],
      );
      if (failed.length === results.length) throw new Error(failed.join(" · "));
      for (const f of failed)
        t.log("scan", "warn", `Skill omitida por error: ${f}`);
      const hits = results.flatMap((r) =>
        r.status === "fulfilled" ? r.value : [],
      );
      const filtered = filterToCommit(hits, inc?.changes ?? commit.changes);
      t.log(
        "scan",
        "info",
        `${hits.length} candidatos en el repo · ${filtered.length} en archivos ${inc ? "con cambios nuevos" : "del commit"}`,
      );
      t.finish(
        "scan",
        "done",
        `${filtered.length} candidatos · 0 tokens${failed.length ? ` · ${failed.length} skill con error` : ""}`,
      );
      return filtered;
    });

    const files = new FileCache((p) => workspace.readFile(commit, p));
    const addedByFile = new Map(
      commit.changes.map((c) => [c.path, new Set(c.addedLines)]),
    );
    const noLines = new Set<number>();
    const anchored = await Promise.all(
      inCommit.map(async (h) =>
        anchorHit(
          h,
          await files.lines(h.file),
          addedByFile.get(h.file) ?? noLines,
        ),
      ),
    );
    const inScope =
      review.coverage === "changes"
        ? anchored.filter((h) => addedByFile.get(h.file)?.has(h.line))
        : anchored;
    if (inScope.length !== anchored.length)
      t.log(
        "scan",
        "info",
        `Sólo cambios del diff: ${inScope.length} de ${anchored.length} candidatos en líneas añadidas/modificadas`,
      );
    const scanned = toFindings(review.id, inScope, addedByFile, rules);
    const { findings, inherited } = review.baseline
      ? inheritFromBaseline(
          review.id,
          scanned,
          repo.listFindings(review.baseline.reviewId),
          new Set((commit.incremental?.changes ?? []).map((c) => c.path)),
          addedByFile,
        )
      : { findings: scanned, inherited: [] };
    if (review.baseline) review.baseline.inherited = inherited.length;
    // Lo que ya se descartó en este repo llega descartado (reversible) y no gasta contexto.
    const suppressed = this.deps.suppressions.keys(repoKey(commit));
    for (const f of findings)
      if (suppressed.has(suppressionKey(f))) {
        f.status = "discarded";
        f.autoDiscarded = true;
      }
    const autoDiscarded = findings.filter((f) => f.autoDiscarded).length;
    if (autoDiscarded)
      t.log(
        "scan",
        "info",
        `${autoDiscarded} candidatos ya se habían descartado en ${commit.project}/${commit.repo}: llegan como descartados (se pueden restaurar)`,
      );
    const ctx = await t.run("context", async () => {
      const profilePath = join(root, ".scotia-audit", "profile.md");
      const hasProfile = existsSync(profilePath);
      t.log(
        "context",
        hasProfile ? "info" : "warn",
        hasProfile
          ? "Perfil del proyecto: .scotia-audit/profile.md"
          : "Sin .scotia-audit/profile.md: se usan los valores por defecto de las skills",
      );
      const profile = compactProfile(
        hasProfile ? readFileSync(profilePath, "utf8") : null,
      );
      const read = (p: string) => files.lines(p);
      const fixed = await Promise.all(
        findings.map(async (f) => {
          const fix = await autofix(f, read);
          if (!fix) return false;
          f.suggestion = fix.suggestion;
          f.suggestionOrigin = "rule";
          f.related = fix.related;
          if (fix.explanation) f.explanation = fix.explanation;
          return true;
        }),
      );
      const autofixed = fixed.filter(Boolean).length;
      // Varios hallazgos del mismo bloque (p. ej. orden A→Z) producen el mismo parche: un solo comentario.
      const seen = new Set<string>();
      for (let i = findings.length - 1; i >= 0; i--) {
        const s = findings[i]!.suggestion;
        if (!s) continue;
        const key = `${findings[i]!.file}|${s.startLine}|${s.endLine}|${s.replacement}`;
        if (seen.has(key)) findings.splice(i, 1);
        else seen.add(key);
      }
      const built = await buildContext(
        findings.filter((f) => !f.autoDiscarded),
        files,
        rules,
        settings.snippetRadius,
        profile,
        review.scope === "diff+importers",
        (done, total) =>
          t.progress(
            "context",
            (100 * done) / total,
            `Regla ${done} de ${total}`,
          ),
      );
      const missing = findings.length - built.snippets;
      if (missing > 0)
        t.log(
          "context",
          "warn",
          `${missing} candidatos sin fragmento (archivo ilegible o regla sin documentar)`,
        );
      t.log(
        "context",
        "info",
        `${autofixed} parches derivados de la regla · ${findings.length - autofixed} con el ejemplo ✅ de la regla como referencia`,
      );
      review.context = {
        ...review.context,
        estimatedTokens: built.estimatedTokens,
        rulesLoaded: built.batches.length,
        snippets: built.snippets,
      };
      const overBudget = built.estimatedTokens > settings.maxContextTokens;
      if (overBudget)
        t.log(
          "context",
          "warn",
          `≈${built.estimatedTokens} tokens > MAX_CONTEXT_TOKENS (${settings.maxContextTokens})`,
        );
      t.finish(
        "context",
        "done",
        `${built.batches.length} de ${review.context.rulesTotal} reglas · ≈${(built.estimatedTokens / 1000).toFixed(1)}k tokens${overBudget ? " · excede MAX_CONTEXT_TOKENS" : ""}`,
      );
      return { ...built, overBudget };
    });

    // La IA no es fatal: si falla, los hallazgos deterministas se guardan igual.
    await t
      .run("ai", async () => {
        if (settings.aiMode === "deterministic") {
          t.finish(
            "ai",
            "skipped",
            "AI_MODE=deterministic: sugerencias desde los ejemplos de cada regla",
          );
        } else if (settings.aiMode === "handoff") {
          const file = await writeHandoffPacket(
            settings.handoffDir,
            review,
            ctx.batches,
          );
          review.status = "awaiting_ai";
          t.finish("ai", "done", `Paquete listo para Copilot Chat: ${file}`);
        } else if (ctx.overBudget) {
          t.finish(
            "ai",
            "error",
            "Se omitió la IA: el contexto excede MAX_CONTEXT_TOKENS.",
            "Sube MAX_CONTEXT_TOKENS en Configuración o analiza menos skills a la vez.",
          );
        } else if (!this.deps.ai) {
          t.finish(
            "ai",
            "error",
            "Puente de Copilot no configurado.",
            "Define COPILOT_BRIDGE_URL y COPILOT_BRIDGE_TOKEN, o usa AI_MODE=handoff.",
          );
        } else if (!ctx.batches.length) {
          t.finish("ai", "skipped", "Sin candidatos que confirmar");
        } else {
          const ai = this.deps.ai;
          const byId = new Map(findings.map((f) => [f.id, f]));
          const out = await new AiEnrichmentService(
            this.deps.aiCache,
            settings.aiConcurrency,
          ).enrich(ai, ctx.batches, byId, files, (done, total) =>
            t.progress("ai", (100 * done) / total, `Lote ${done} de ${total}`),
          );
          for (const err of out.errors) t.log("ai", "warn", err);
          const detail = `${out.applied} vía ${ai.source === "fixture" ? "IA simulada" : "Copilot"} · ${out.cached} desde caché${out.errors.length ? ` · ${out.errors.length} de ${ctx.batches.length} lotes con error` : ""}`;
          const allFailed = out.errors.length === ctx.batches.length;
          t.finish(
            "ai",
            allFailed ? "error" : "done",
            detail,
            allFailed ? errorHint("ai", out.errors[0] ?? "") : null,
          );
        }
      })
      .catch((e: unknown) => {
        if (!(e instanceof StageError)) throw e;
      });

    await t.run("save", async () => {
      // La IA puede mover el hallazgo a la línea exacta del cambio.
      for (const f of findings)
        f.inDiff = addedByFile.get(f.file)?.has(f.line) ?? false;
      review.context.falsePositives = findings.filter(
        (f) => f.verdict === "false_positive",
      ).length;
      t.progress("save", 50, "Escribiendo en SQLite…");
      findings.push(...inherited);
      repo.replaceFindings(review.id, findings);
      if (inherited.length)
        t.log(
          "save",
          "info",
          `${inherited.length} hallazgos heredados de la revisión ${review.baseline?.reviewId} (con su estado y comentarios ya publicados)`,
        );
      if (review.status === "scanning") review.status = "ready";
      if (review.context.falsePositives)
        t.log(
          "save",
          "info",
          `${review.context.falsePositives} descartados como falso positivo`,
        );
      t.finish(
        "save",
        "done",
        `${findings.length - review.context.falsePositives} hallazgos`,
      );
    });
  }
}

/** Sólo candidatos en archivos que el commit (o el incremento) tocó. */
function filterToCommit(
  hits: ScanHitDomainModel[],
  changes: CommitDomainModel["changes"],
): ScanHitDomainModel[] {
  const paths = new Set(
    changes.filter((c) => c.type !== "DELETE").map((c) => c.path),
  );
  const seen = new Set<string>();
  return hits.filter((h) => {
    if (!paths.has(h.file)) return false;
    const key = `${h.ruleId}|${h.file}|${h.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Revisión incremental. Devuelve:
 * - `findings`: candidatos nuevos que siguen el flujo normal (contexto + IA).
 * - `inherited`: copias de la revisión previa que no hace falta volver a
 *   analizar, con su estado, edición e id de comentario publicado:
 *   · el mismo candidato reapareció en un archivo con cambios nuevos, o
 *   · su archivo no se tocó desde la revisión previa y sigue en el PR.
 */
function inheritFromBaseline(
  reviewId: string,
  scanned: FindingDomainModel[],
  previous: FindingDomainModel[],
  touched: Set<string>,
  prAdded: Map<string, Set<number>>,
): { findings: FindingDomainModel[]; inherited: FindingDomainModel[] } {
  const key = (f: FindingDomainModel) =>
    `${f.skill}|${f.ruleId}|${f.file}|${f.text.trim()}`;
  const prevByKey = new Map(previous.map((p) => [key(p), p]));
  const inherited: FindingDomainModel[] = [];
  const copy = (p: FindingDomainModel, line: number): FindingDomainModel => ({
    ...p,
    id: `${reviewId}-h${inherited.length + 1}`,
    inDiff: prAdded.get(p.file)?.has(line) ?? false,
    inheritedFrom: p.inheritedFrom ?? p.id,
    line,
    reviewId,
    // El mismo bloque pudo moverse de línea con los commits nuevos.
    suggestion: p.suggestion && {
      ...p.suggestion,
      endLine: p.suggestion.endLine + line - p.line,
      startLine: p.suggestion.startLine + line - p.line,
    },
  });
  const findings = scanned.filter((f) => {
    const p = prevByKey.get(key(f));
    if (!p) return true;
    prevByKey.delete(key(f));
    inherited.push(copy(p, f.line));
    return false;
  });
  for (const p of prevByKey.values())
    if (!touched.has(p.file) && prAdded.has(p.file))
      inherited.push(copy(p, p.line));
  return { findings, inherited };
}

function toFindings(
  reviewId: string,
  hits: ScanHitDomainModel[],
  added: Map<string, Set<number>>,
  rules: AppDeps["rules"],
): FindingDomainModel[] {
  return hits.map((h, i) => {
    const rule = rules.getRule(h.skill, h.ruleId);
    const category = rules.categoryFor(h.skill, h.categoryName);
    const noteEs = h.note ? rules.translateNote(h.note) : "";
    const note = noteEs ? capitalize(noteEs) : "";
    return {
      aiSource: "deterministic",
      categoryId: category.id,
      customComment: null,
      example: rule?.correctExample ?? null,
      explanation:
        [note && `${note}.`, rule?.summary]
          .filter(Boolean)
          .join(" ")
          .slice(0, 700) || `Incumple ${h.ruleId}.`,
      file: h.file,
      heuristic: h.heuristic,
      id: `${reviewId}-f${i + 1}`,
      inDiff: added.get(h.file)?.has(h.line) ?? false,
      incorrectExample: rule?.incorrectExample ?? null,
      line: h.line,
      note: noteEs,
      publishedCommentId: null,
      reviewId,
      ruleId: h.ruleId,
      ruleTitle: rule?.title ?? h.ruleId,
      severity: h.impact,
      skill: h.skill,
      status: "pending",
      suggestion: null,
      text: h.text,
      verdict: h.heuristic ? "unverified" : "confirmed",
    } satisfies FindingDomainModel;
  });
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

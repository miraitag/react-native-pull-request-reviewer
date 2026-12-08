/** Lecturas y edición de hallazgos (estado, comentario personalizado). */
import {
  buildCommentMarkdown,
  categoriesFor,
  type CategoryStatDto,
  type DeleteReviewsRequest,
  type FileContentDto,
  type FindingDto,
  type ReviewDto,
  type ReviewSummaryDto,
  type RuleStatDto,
  type Severity,
  type UpdateFindingRequest,
} from "@rnr/shared";
import {
  suppressionKey,
  type FindingDomainModel,
} from "../domain/model/finding.domain-model.ts";
import type { RuleDomainModel } from "../domain/model/rule.domain-model.ts";
import {
  normalizeStep,
  repoKey,
  type ReviewDomainModel,
} from "../domain/model/review.domain-model.ts";
import type { AppDeps } from "./deps.ts";
import { NotFoundError } from "./handoff.use-case.ts";

export function resolveTarget(
  review: ReviewDomainModel,
  configured: AppDeps["settings"]["commentTarget"],
): "commit" | "pull-request" {
  // Las líneas de un PR completo sólo existen en el diff del PR.
  if (review.commit.kind === "pull-request") return "pull-request";
  if (configured === "commit") return "commit";
  if (configured === "pull-request")
    return review.commit.pullRequestId !== null ? "pull-request" : "commit";
  return review.commit.pullRequestId !== null ? "pull-request" : "commit";
}

export function resolveFormat(
  target: "commit" | "pull-request",
  configured: AppDeps["settings"]["suggestionFormat"],
): "suggestion" | "diff" {
  if (configured !== "auto") return configured;
  // ```suggestion sólo tiene botón "Aplicar" en comentarios de PR.
  return target === "pull-request" ? "suggestion" : "diff";
}

export function generatedComment(
  f: FindingDomainModel,
  format: "suggestion" | "diff",
): string {
  return buildCommentMarkdown(
    {
      example: f.example,
      explanation: f.explanation,
      file: f.file,
      inDiff: f.inDiff,
      line: f.line,
      related: f.related ?? [],
      ruleId: f.ruleId,
      ruleTitle: f.ruleTitle,
      severity: f.severity,
      suggestion: f.suggestion,
    },
    format,
  );
}

export class ReviewQueryUseCase {
  constructor(private readonly deps: AppDeps) {}

  list(limit = 30): ReviewDto[] {
    return this.deps.repo.listReviews(limit).map((r) => this.toReviewDto(r));
  }

  summary(id: string): ReviewSummaryDto {
    const review = this.mustReview(id);
    const findings = this.deps.repo
      .listFindings(id)
      .filter((f) => f.verdict !== "false_positive");
    const skills = this.deps.rules.skills();
    const categories: CategoryStatDto[] = review.skills.flatMap((skill) => {
      const mine = findings.filter((f) => f.skill === skill);
      return categoriesFor(skills, skill, mine.map((f) => f.categoryId)).map(
        (c) => ({ c, items: mine.filter((f) => f.categoryId === c.id), skill }),
      );
    }).map(({ c, items, skill }) => {
      const bySeverity: Record<Severity, number> = {
        CRITICAL: 0,
        HIGH: 0,
        LOW: 0,
        MEDIUM: 0,
      };
      const rules = new Map<
        string,
        { count: number; ruleId: string; ruleTitle: string; severity: Severity }
      >();
      for (const f of items) {
        bySeverity[f.severity]++;
        const r = rules.get(f.ruleId) ?? {
          count: 0,
          ruleId: f.ruleId,
          ruleTitle:
            this.deps.rules.getRule(f.skill, f.ruleId)?.title ?? f.ruleTitle,
          severity: f.severity,
        };
        r.count++;
        rules.set(f.ruleId, r);
      }
      return {
        bySeverity,
        categoryId: c.id,
        reviewed: items.filter((f) => f.status !== "pending").length,
        rules: [...rules.values()],
        skill,
        total: items.length,
      };
    });
    return {
      categories,
      context: {
        ...review.context,
        maxTokens: this.deps.settings.maxContextTokens,
      },
      review: this.toReviewDto(review),
    };
  }

  findings(id: string, includeFalsePositives: boolean): FindingDto[] {
    const review = this.mustReview(id);
    const format = resolveFormat(
      resolveTarget(review, this.deps.settings.commentTarget),
      this.deps.settings.suggestionFormat,
    );
    return this.deps.repo
      .listFindings(id)
      .filter((f) => includeFalsePositives || f.verdict !== "false_positive")
      .map((f) =>
        toFindingDto(f, format, this.deps.rules.getRule(f.skill, f.ruleId)),
      );
  }

  async file(id: string, path: string): Promise<FileContentDto> {
    const review = this.mustReview(id);
    const change = review.commit.changes.find((c) => c.path === path);
    if (!change) throw new NotFoundError("El archivo no pertenece al commit");
    return {
      addedLines: change.addedLines,
      content: await this.deps.workspace.readFile(review.commit, path),
      path,
    };
  }

  async updateFinding(
    findingId: string,
    req: UpdateFindingRequest,
  ): Promise<FindingDto> {
    const f = this.deps.repo.getFinding(findingId);
    if (!f) throw new NotFoundError(`Hallazgo ${findingId} no encontrado`);
    const review = this.mustReview(f.reviewId);
    const format = resolveFormat(
      resolveTarget(review, this.deps.settings.commentTarget),
      this.deps.settings.suggestionFormat,
    );
    if (req.suggestion !== undefined) {
      // Sólo se guarda la propuesta: el archivo del repositorio no se modifica.
      if (req.suggestion === null) {
        f.suggestion = null;
        f.suggestionOrigin = null;
      } else {
        const lines = (
          await this.deps.workspace.readFile(review.commit, f.file)
        ).split(/\r?\n/);
        const start = Math.min(req.suggestion.startLine, lines.length);
        const end = Math.min(
          Math.max(start, req.suggestion.endLine),
          lines.length,
        );
        f.suggestion = {
          endLine: end,
          original: lines.slice(start - 1, end),
          replacement: req.suggestion.replacement,
          startLine: start,
        };
        f.suggestionOrigin = "manual";
      }
    }
    if (req.commentMarkdown !== undefined) {
      const generated = generatedComment(f, format);
      // Vacío o igual al generado = volver al comentario automático.
      f.customComment =
        !req.commentMarkdown.trim() ||
        req.commentMarkdown.trim() === generated.trim()
          ? null
          : req.commentMarkdown;
      if (f.customComment && !req.status) f.status = "edited";
    }
    const wasDiscarded = f.status === "discarded";
    if (req.status) f.status = req.status;
    if (f.status === "edited" && !f.customComment) f.status = "accepted";
    const isDiscarded = f.status === "discarded";
    if (wasDiscarded !== isDiscarded) {
      // Descartar = recordarlo en este repo; restaurar = olvidarlo.
      const repo = repoKey(review.commit);
      if (isDiscarded)
        this.deps.suppressions.add(repo, suppressionKey(f), f.id);
      else {
        this.deps.suppressions.remove(repo, suppressionKey(f));
        f.autoDiscarded = false;
      }
    }
    this.deps.repo.saveFinding(f);
    return toFindingDto(f, format, this.deps.rules.getRule(f.skill, f.ruleId));
  }

  /** Decisiones humanas por regla: sin hallazgos heredados (copias) ni descartes automáticos. */
  ruleStats(): RuleStatDto[] {
    const mock = new Set(
      this.deps.repo
        .listReviews(100_000)
        .filter((r) => r.mock)
        .map((r) => r.id),
    );
    const stats = new Map<string, RuleStatDto>();
    for (const f of this.deps.repo.allFindings()) {
      if (mock.has(f.reviewId) || f.inheritedFrom || f.autoDiscarded) continue;
      const key = `${f.skill}/${f.ruleId}`;
      const s = stats.get(key) ?? {
        accepted: 0,
        discarded: 0,
        pending: 0,
        ruleId: f.ruleId,
        ruleTitle: this.deps.rules.getRule(f.skill, f.ruleId)?.title ?? f.ruleTitle,
        skill: f.skill,
      };
      if (f.status === "discarded") s.discarded++;
      else if (f.status === "pending") s.pending++;
      else s.accepted++;
      stats.set(key, s);
    }
    const rate = (s: RuleStatDto) =>
      s.discarded / Math.max(1, s.accepted + s.discarded);
    return [...stats.values()].sort(
      (a, b) => rate(b) - rate(a) || b.discarded - a.discarded,
    );
  }

  delete(id: string): void {
    this.deps.repo.deleteReview(id);
  }

  /** Marca/desmarca "Finalizado sin hallazgos" (sólo si no hay nada aprobado por enviar). */
  setCompleted(id: string, completed: boolean): ReviewDto {
    const r = this.deps.repo.getReview(id);
    if (!r) throw new NotFoundError(`Revisión ${id} no encontrada`);
    const toSend = this.deps.repo
      .listFindings(id)
      .some(
        (f) =>
          f.publishedCommentId === null &&
          (f.status === "accepted" || f.status === "edited"),
      );
    if (completed && r.status === "ready" && !toSend) r.status = "completed";
    else if (!completed && r.status === "completed") r.status = "ready";
    this.deps.repo.saveReview(r);
    return this.toReviewDto(r);
  }

  /**
   * Borra varias revisiones o todo el historial. Las que siguen analizándose
   * se conservan: el proceso en segundo plano las volvería a guardar.
   */
  deleteMany(req: DeleteReviewsRequest): { deleted: number; skipped: number } {
    const running = this.deps.repo
      .listReviews(1000)
      .filter((r) => r.status === "scanning")
      .map((r) => r.id);
    if ("all" in req)
      return {
        deleted: this.deps.repo.deleteAllReviews(running),
        skipped: running.length,
      };
    const busy = new Set(running);
    let deleted = 0;
    for (const id of new Set(req.ids)) {
      if (busy.has(id) || !this.deps.repo.getReview(id)) continue;
      this.deps.repo.deleteReview(id);
      deleted++;
    }
    return { deleted, skipped: req.ids.length - deleted };
  }

  toReviewDto(r: ReviewDomainModel): ReviewDto {
    const c = r.commit;
    const findings = this.deps.repo.listFindings(r.id);
    const target = resolveTarget(r, this.deps.settings.commentTarget);
    return {
      additions: c.changes.reduce((n, x) => n + x.additions, 0),
      aiMode: r.aiMode,
      author: c.author,
      baseline: r.baseline
        ? {
            commitId: r.baseline.commitId,
            inherited: r.baseline.inherited,
            reviewId: r.baseline.reviewId,
            shortId: r.baseline.commitId.slice(0, 7),
          }
        : null,
      branches: c.branches ?? null,
      commitId: c.commitId,
      createdAt: r.createdAt,
      deletions: c.changes.reduce((n, x) => n + x.deletions, 0),
      error: r.error,
      filesChanged: c.changes.length,
      id: r.id,
      kind: c.kind ?? "commit",
      message: c.message,
      project: c.project,
      pullRequestId: c.pullRequestId,
      repo: c.repo,
      scope: r.scope,
      shortId: c.shortId,
      skillVersions: r.skillVersions ?? {},
      status: r.status,
      steps: r.steps.map(normalizeStep),
      suggestionFormat: resolveFormat(
        target,
        this.deps.settings.suggestionFormat,
      ),
      totalFindings: findings.filter((f) => f.verdict !== "false_positive")
        .length,
      mock: r.mock ?? false,
      webUrl: c.webUrl,
    };
  }

  private mustReview(id: string): ReviewDomainModel {
    const r = this.deps.repo.getReview(id);
    if (!r) throw new NotFoundError(`Revisión ${id} no encontrada`);
    return r;
  }
}

export function toFindingDto(
  finding: FindingDomainModel,
  format: "suggestion" | "diff",
  rule: RuleDomainModel | null = null,
): FindingDto {
  // Revisiones antiguas no guardaron los ejemplos: se completan desde la regla.
  const f = {
    ...finding,
    example: finding.example ?? rule?.correctExample ?? null,
  };
  return {
    aiSource: f.aiSource,
    autoDiscarded: !!f.autoDiscarded,
    categoryId: f.categoryId,
    commentMarkdown: f.customComment ?? generatedComment(f, format),
    edited: f.customComment !== null,
    example: f.example,
    explanation: f.explanation,
    file: f.file,
    heuristic: f.heuristic,
    id: f.id,
    inDiff: f.inDiff,
    incorrectExample: f.incorrectExample ?? rule?.incorrectExample ?? null,
    inherited: !!f.inheritedFrom,
    line: f.line,
    note: f.note,
    published: f.publishedCommentId !== null,
    related: f.related ?? [],
    reviewId: f.reviewId,
    ruleId: f.ruleId,
    ruleTitle: f.ruleTitle,
    severity: f.severity,
    skill: f.skill,
    status: f.status,
    suggestion: f.suggestion,
    suggestionOrigin: f.suggestion
      ? (f.suggestionOrigin ?? (f.aiSource === "deterministic" ? "rule" : "ai"))
      : null,
    text: f.text,
    verdict: f.verdict,
  };
}

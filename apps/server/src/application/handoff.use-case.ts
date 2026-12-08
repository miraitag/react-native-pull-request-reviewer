/**
 * Modo handoff: la plataforma prepara un paquete autocontenido para Copilot
 * Chat (no hace falta que Copilot lea el repo) y luego importa el JSON que
 * Copilot devuelve. Cero instalaciones, 100% dentro de la política.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  aiBatchResultSchema,
  extractJson,
  type HandoffPacketDto,
} from "@rnr/shared";
import type { AiBatch } from "../domain/gateway/ports.ts";
import {
  isAddedLine,
  type ReviewDomainModel,
} from "../domain/model/review.domain-model.ts";
import type { AppDeps } from "./deps.ts";
import {
  SYSTEM_PROMPT,
  buildBatchPrompt,
  compactProfile,
} from "./ai-prompt.ts";
import { applyAiResult } from "./ai-enrichment.service.ts";
import { FileCache, buildContext } from "./context-builder.ts";
import { FixtureAiAdapter } from "../infrastructure/ai/fixture-ai.adapter.ts";

export function buildHandoffPrompt(
  review: ReviewDomainModel,
  batches: AiBatch[],
): string {
  const total = batches.reduce((n, b) => n + b.hits.length, 0);
  return [
    `# Revisión de commit ${review.commit.shortId} · ${review.commit.project}/${review.commit.repo}`,
    `> Pega este archivo completo en Copilot Chat (o adjúntalo con #file) y copia la respuesta JSON en el Revisor RN.`,
    SYSTEM_PROMPT,
    `Hay ${total} candidatos en ${batches.length} reglas. Devuelve un único objeto {"results":[…]} con un elemento por candidato.`,
    ...batches.map(buildBatchPrompt),
  ].join("\n\n");
}

export async function writeHandoffPacket(
  dir: string,
  review: ReviewDomainModel,
  batches: AiBatch[],
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${review.id}.prompt.md`);
  await writeFile(file, buildHandoffPrompt(review, batches));
  return file;
}

export class HandoffUseCase {
  constructor(private readonly deps: AppDeps) {}

  async packet(reviewId: string): Promise<HandoffPacketDto> {
    const { review, batches } = await this.batchesFor(reviewId);
    const prompt = buildHandoffPrompt(review, batches);
    const fileName = await writeHandoffPacket(
      this.deps.settings.handoffDir,
      review,
      batches,
    );
    return {
      fileName,
      findingCount: batches.reduce((n, b) => n + b.hits.length, 0),
      prompt,
    };
  }

  async import(
    reviewId: string,
    json: string,
  ): Promise<{ applied: number; ignored: number }> {
    const review = this.mustReview(reviewId);
    const parsed = aiBatchResultSchema.parse(extractJson(json));
    const findings = this.deps.repo.listFindings(reviewId);
    const byId = new Map(findings.map((f) => [f.id, f]));
    const files = new FileCache((p) =>
      this.deps.workspace.readFile(review.commit, p),
    );
    let applied = 0;
    for (const r of parsed.results) {
      const f = byId.get(r.id);
      if (!f || f.customComment) continue;
      await applyAiResult(f, r, files, "handoff");
      f.inDiff = isAddedLine(review.commit, f.file, f.line);
      this.deps.repo.saveFinding(f);
      applied++;
    }
    review.context.falsePositives = findings.filter(
      (f) => f.verdict === "false_positive",
    ).length;
    if (review.status === "awaiting_ai") review.status = "ready";
    const ai = review.steps.find((s) => s.id === "ai");
    if (ai) {
      ai.state = "done";
      ai.detail = `${applied} respuestas importadas desde Copilot Chat`;
    }
    this.deps.repo.saveReview(review);
    return { applied, ignored: parsed.results.length - applied };
  }

  /** Sólo modo mock: respuesta de ejemplo para probar la importación. */
  async sample(reviewId: string, fixturesDir: string): Promise<string> {
    const findings = this.deps.repo.listFindings(reviewId);
    const fixture = new FixtureAiAdapter(fixturesDir);
    const results = findings.flatMap((f) =>
      fixture.lookup(f.ruleId, [{ file: f.file, id: f.id, line: f.line }]),
    );
    return JSON.stringify({ results }, null, 2);
  }

  private async batchesFor(
    reviewId: string,
  ): Promise<{ batches: AiBatch[]; review: ReviewDomainModel }> {
    const review = this.mustReview(reviewId);
    const findings = this.deps.repo
      .listFindings(reviewId)
      .filter(
        (f) =>
          f.status === "pending" &&
          f.verdict !== "false_positive" &&
          !f.customComment,
      );
    const files = new FileCache((p) =>
      this.deps.workspace.readFile(review.commit, p),
    );
    const root = await this.deps.workspace.prepare(review.commit);
    const profilePath = join(root, ".scotia-audit", "profile.md");
    const profile = compactProfile(
      existsSync(profilePath) ? readFileSync(profilePath, "utf8") : null,
    );
    const ctx = await buildContext(
      findings,
      files,
      this.deps.rules,
      this.deps.settings.snippetRadius,
      profile,
    );
    return { batches: ctx.batches, review };
  }

  private mustReview(id: string): ReviewDomainModel {
    const r = this.deps.repo.getReview(id);
    if (!r) throw new NotFoundError(`Revisión ${id} no encontrada`);
    return r;
  }
}

export class NotFoundError extends Error {}

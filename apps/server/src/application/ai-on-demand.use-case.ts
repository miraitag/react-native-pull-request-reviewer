/**
 * "Generar / regenerar sugerencia" para uno o varios hallazgos. Con el puente
 * la sugerencia sólo se pide cuando se necesita: no se gastan tokens en lo que
 * se descarta sin abrir.
 */
import type { FindingDto } from "@rnr/shared";
import { isAddedLine } from "../domain/model/review.domain-model.ts";
import type { AppDeps } from "./deps.ts";
import { AiEnrichmentService } from "./ai-enrichment.service.ts";
import { FileCache, buildContext } from "./context-builder.ts";
import { NotFoundError } from "./handoff.use-case.ts";
import {
  resolveFormat,
  resolveTarget,
  toFindingDto,
} from "./review-query.use-case.ts";

export class AiUnavailableError extends Error {}

export class AiOnDemandUseCase {
  constructor(private readonly deps: AppDeps) {}

  async execute(findingId: string, instruction?: string): Promise<FindingDto> {
    const f = this.deps.repo.getFinding(findingId);
    if (!f) throw new NotFoundError(`Hallazgo ${findingId} no encontrado`);
    const review = this.deps.repo.getReview(f.reviewId)!;
    const ai = this.deps.ai;
    if (!ai)
      throw new AiUnavailableError(
        'La IA bajo demanda requiere AI_MODE=bridge (puente de Copilot). En modo handoff usa "Preparar para Copilot".',
      );

    const files = new FileCache((p) =>
      this.deps.workspace.readFile(review.commit, p),
    );
    const ctx = await buildContext(
      [f],
      files,
      this.deps.rules,
      this.deps.settings.snippetRadius,
      null,
    );
    const batch = ctx.batches[0];
    if (!batch)
      throw new NotFoundError(
        "No hay contexto para este hallazgo (¿regla o archivo inexistente?)",
      );
    if (instruction)
      batch.rule = {
        ...batch.rule,
        excerpt: `${batch.rule.excerpt}\n\nInstrucción adicional de la persona revisora: ${instruction.slice(0, 500)}`,
      };

    // Regenerar = saltar caché: usamos un caché vacío para este lote.
    const noCache = {
      get: () => null,
      set: (k: string, v: Parameters<AppDeps["aiCache"]["set"]>[1]) =>
        this.deps.aiCache.set(k, v),
    };
    const out = await new AiEnrichmentService(noCache, 1).enrich(
      ai,
      [batch],
      new Map([[f.id, f]]),
      files,
    );
    if (out.errors.length) throw new Error(out.errors[0]);
    f.inDiff = isAddedLine(review.commit, f.file, f.line);
    f.customComment = null;
    this.deps.repo.saveFinding(f);
    return toFindingDto(
      f,
      resolveFormat(
        resolveTarget(review, this.deps.settings.commentTarget),
        this.deps.settings.suggestionFormat,
      ),
      this.deps.rules.getRule(f.skill, f.ruleId),
    );
  }
}

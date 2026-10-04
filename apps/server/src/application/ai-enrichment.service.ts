/**
 * Aplica la IA (vía Copilot) sobre hallazgos que ya tienen contenido
 * determinista. Si la IA falla, los hallazgos siguen siendo revisables.
 */
import type { AiFindingResult } from '@rnr/shared';
import type { AiBatch, AiCacheRepository, AiReviewGateway } from '../domain/gateway/ports.ts';
import type { FindingDomainModel } from '../domain/model/finding.domain-model.ts';
import { mapLimit } from '../infrastructure/scanner/skills-scanner.gateway.ts';
import { cacheKey, type FileCache } from './context-builder.ts';

export interface EnrichmentOutcome {
  applied: number;
  cached: number;
  errors: string[];
}

export class AiEnrichmentService {
  constructor(private readonly cache: AiCacheRepository, private readonly concurrency: number) {}

  async enrich(gateway: AiReviewGateway, batches: AiBatch[], findings: Map<string, FindingDomainModel>, files: FileCache): Promise<EnrichmentOutcome> {
    const outcome: EnrichmentOutcome = { applied: 0, cached: 0, errors: [] };
    await mapLimit(batches, this.concurrency, async (batch) => {
      const pending: AiBatch['hits'] = [];
      for (const h of batch.hits) {
        const hit = this.cache.get(cacheKey(batch.rule.id, h));
        const f = findings.get(h.id);
        if (!hit || !f) { pending.push(h); continue; }
        outcome.cached++;
        await applyAiResult(f, { ...hit, id: h.id }, files, 'cache');
      }
      if (!pending.length) return;
      try {
        const results = await gateway.review({ ...batch, hits: pending });
        for (const r of results) {
          const f = findings.get(r.id);
          const h = pending.find((p) => p.id === r.id);
          if (!f || !h) continue;
          await applyAiResult(f, r, files, gateway.source);
          this.cache.set(cacheKey(batch.rule.id, h), r);
          outcome.applied++;
        }
      } catch (e) {
        outcome.errors.push(`${batch.rule.id}: ${(e as Error).message}`);
      }
    });
    return outcome;
  }
}

export async function applyAiResult(
  finding: FindingDomainModel,
  result: AiFindingResult,
  files: FileCache,
  source: FindingDomainModel['aiSource'],
): Promise<void> {
  finding.verdict = result.verdict;
  finding.explanation = result.explanation || finding.explanation;
  finding.aiSource = source;
  if (result.verdict === 'false_positive') {
    finding.suggestion = null;
    return;
  }
  if (result.suggestion) {
    const lines = await files.lines(finding.file);
    const start = Math.max(1, Math.min(result.suggestion.startLine, lines.length || 1));
    const end = Math.max(start, Math.min(result.suggestion.endLine, lines.length || start));
    finding.suggestion = { endLine: end, original: lines.slice(start - 1, end), replacement: result.suggestion.replacement, startLine: start };
  }
}

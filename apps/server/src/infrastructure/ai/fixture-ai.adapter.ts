/**
 * IA simulada para el modo mock: devuelve respuestas grabadas
 * (fixtures/mock-commit/ai-results.json) con el mismo formato que Copilot.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiFindingResult } from '@rnr/shared';
import type { AiBatch, AiReviewGateway } from '../../domain/gateway/ports.ts';

type FixtureEntry = Omit<AiFindingResult, 'id'>;

export class FixtureAiAdapter implements AiReviewGateway {
  readonly source = 'fixture' as const;
  private readonly data: Record<string, FixtureEntry>;

  constructor(fixturesDir: string) {
    this.data = JSON.parse(readFileSync(join(fixturesDir, 'ai-results.json'), 'utf8')) as Record<string, FixtureEntry>;
  }

  async health(): Promise<string> {
    return 'IA simulada (USE_MOCK=true)';
  }

  async review(batch: AiBatch): Promise<AiFindingResult[]> {
    await new Promise((r) => setTimeout(r, 150));
    return this.lookup(batch.rule.id, batch.hits);
  }

  lookup(ruleId: string, hits: { file: string; id: string; line: number }[]): AiFindingResult[] {
    return hits.flatMap((h) => {
      const entry = this.data[`${ruleId}|${h.file}|${h.line}`];
      return entry ? [{ ...entry, id: h.id }] : [];
    });
  }
}

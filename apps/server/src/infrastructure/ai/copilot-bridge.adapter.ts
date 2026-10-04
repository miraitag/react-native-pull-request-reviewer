/**
 * Adaptador al puente local de Copilot (tools/vscode-bridge). La extensión usa
 * la API vscode.lm con la licencia de Copilot de la persona: no hay API keys
 * ni endpoints nuevos, todo pasa por el canal ya aprobado.
 */
import { parseAiBatchResult, type AiFindingResult } from '@rnr/shared';
import type { AiBatch, AiReviewGateway } from '../../domain/gateway/ports.ts';
import { SYSTEM_PROMPT, buildBatchPrompt } from '../../application/ai-prompt.ts';

export class CopilotBridgeAdapter implements AiReviewGateway {
  readonly source = 'bridge' as const;

  constructor(private readonly url: string, private readonly token: string) {}

  async health(): Promise<string> {
    const res = await this.call('GET', '/v1/health');
    const data = (await res.json()) as { models?: string[] };
    return `Puente activo · modelos: ${(data.models ?? []).join(', ') || 'ninguno disponible'}`;
  }

  async review(batch: AiBatch): Promise<AiFindingResult[]> {
    const res = await this.call('POST', '/v1/complete', { system: SYSTEM_PROMPT, user: buildBatchPrompt(batch) });
    const data = (await res.json()) as { text: string };
    const parsed = parseAiBatchResult(data.text);
    const ids = new Set(batch.hits.map((h) => h.id));
    return parsed.results.filter((r) => ids.has(r.id));
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${this.url.replace(/\/+$/, '')}${path}`, {
      body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', 'X-Bridge-Token': this.token },
      method,
      signal: AbortSignal.timeout(180_000),
    }).catch((e: Error) => {
      throw new Error(`No responde el puente de Copilot en ${this.url} (¿VS Code abierto con la extensión rn-reviewer-bridge?): ${e.message}`);
    });
    if (!res.ok) throw new Error(`Puente de Copilot ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res;
  }
}

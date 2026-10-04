/**
 * Prompt compacto para Copilot. Reglas de ahorro de tokens:
 *  - un lote por regla (el extracto de la regla viaja una sola vez),
 *  - sólo ±SNIPPET_RADIUS líneas numeradas por candidato,
 *  - salida JSON corta; el Markdown para Bitbucket se arma en código.
 */
import type { AiBatch } from '../domain/gateway/ports.ts';

export const SYSTEM_PROMPT = [
  'Eres un revisor de código React Native que aplica las skills de arquitectura y calidad de Scotia Móvil MX.',
  'Para cada candidato decide si la regla realmente se incumple (confirmed) o es un falso positivo (false_positive).',
  'Si es confirmed, propone el parche mínimo: rango de líneas a reemplazar (startLine..endLine, numeración del fragmento) y el texto de reemplazo con la indentación original.',
  'No cambies comportamiento ni toques código fuera del rango. Si el arreglo requiere varios archivos, explica el cambio y deja suggestion en null.',
  'La explicación va en español, máximo 2 frases, dirigida al autor del commit.',
  'Responde SOLO con JSON válido, sin texto adicional, con la forma:',
  '{"results":[{"id":"<id>","verdict":"confirmed|false_positive","explanation":"…","suggestion":{"startLine":1,"endLine":1,"replacement":"…"}|null}]}',
].join('\n');

export function buildBatchPrompt(batch: AiBatch): string {
  const head = [`## Regla \`${batch.rule.id}\``, batch.rule.excerpt];
  if (batch.profile) head.push(`## Perfil del proyecto (.scotia-audit/profile.md)\n${batch.profile}`);
  const hits = batch.hits.map((h) => {
    const numbered = h.snippet.text.split('\n').map((l, i) => `${String(h.snippet.startLine + i).padStart(4)}| ${l}`).join('\n');
    const imports = h.imports ? `\nFirmas importadas (sólo referencia, no editar):\n\`\`\`ts\n${h.imports}\n\`\`\`` : '';
    return `### Candidato ${h.id}\nArchivo: ${h.file} · línea ${h.line}${h.note ? ` · detector: ${h.note}` : ''}\n\`\`\`tsx\n${numbered}\n\`\`\`${imports}`;
  });
  return [...head, '## Candidatos', ...hits].join('\n\n');
}

/** Estimación barata (~4 caracteres por token) para el presupuesto de contexto. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export function compactProfile(profile: string | null): string | null {
  if (!profile) return null;
  const keep = profile
    .split('\n')
    .map((l) => l.replace(/\s+#.*$/, '').trim())
    .filter((l) => l && !l.startsWith('#') && !/:\s*$/.test(l) && !/:\s*unknown$/.test(l));
  return keep.join('\n').slice(0, 700);
}

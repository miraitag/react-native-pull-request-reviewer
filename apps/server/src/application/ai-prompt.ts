/**
 * Prompt compacto para Copilot. Reglas de ahorro de tokens:
 *  - un lote por regla (el extracto de la regla viaja una sola vez),
 *  - sólo ±SNIPPET_RADIUS líneas numeradas por candidato,
 *  - salida JSON corta; el Markdown para Bitbucket se arma en código.
 */
import type { AiBatch } from "../domain/gateway/ports.ts";

export const SYSTEM_PROMPT = [
  "Eres un revisor de código React Native que aplica las skills de arquitectura y calidad de Scotia Móvil MX.",
  "Para cada candidato decide si la regla realmente se incumple (confirmed) o es un falso positivo (false_positive).",
  "La línea del detector es aproximada (a veces marca el inicio de una llamada encadenada o de un bloque). Ubica la línea EXACTA del problema dentro del fragmento.",
  "Si es confirmed, entrega una solución aplicable, no un concepto:",
  "- suggestion: el parche mínimo sobre ESTE archivo, empezando en la línea exacta del problema (startLine..endLine, numeración del fragmento). replacement es código final que compila, con la indentación original y los nombres reales del código (tipos, mappers, variables), nunca nombres genéricos del ejemplo de la regla.",
  "- related: si la solución necesita cambios en otros archivos (crear o ampliar un mapper, declarar el Request en el data model, mover un texto a values…), un elemento por archivo con file (ruta relativa al repo), note (qué hacer, 1 frase) y code (el código exacto a agregar o reemplazar). Deduce rutas y nombres de los imports del fragmento y de las firmas importadas. Si no aplica, [].",
  "No cambies comportamiento ni toques código fuera del rango. Deja suggestion en null sólo si el cambio en este archivo es imposible de expresar como reemplazo de líneas.",
  "Todo el texto que escribas va en español (aunque la regla esté en inglés): no copies frases en inglés de la regla. Sólo los identificadores de código se dejan tal cual.",
  "title: el título de la regla traducido al español, corto (máx. 10 palabras).",
  "explanation: máximo 3 frases dirigidas al autor: qué código concreto incumple (cítalo con backticks), por qué según la regla y qué cambia la solución.",
  "Responde SOLO con JSON válido, sin texto adicional, con la forma:",
  '{"results":[{"id":"<id>","verdict":"confirmed|false_positive","title":"…","explanation":"…","suggestion":{"startLine":1,"endLine":1,"replacement":"…"}|null,"related":[{"file":"src/…","note":"…","code":"…"}]}]}',
].join("\n");

export function buildBatchPrompt(batch: AiBatch): string {
  const head = [`## Regla \`${batch.rule.id}\``, batch.rule.excerpt];
  if (batch.profile)
    head.push(
      `## Perfil del proyecto (.scotia-audit/profile.md)\n${batch.profile}`,
    );
  const hits = batch.hits.map((h) => {
    const numbered = h.snippet.text
      .split("\n")
      .map((l, i) => `${String(h.snippet.startLine + i).padStart(4)}| ${l}`)
      .join("\n");
    const imports = h.imports
      ? `\nFirmas importadas (sólo referencia, no editar):\n\`\`\`ts\n${h.imports}\n\`\`\``
      : "";
    return `### Candidato ${h.id}\nArchivo: ${h.file} · línea ${h.line}${h.note ? ` · detector: ${h.note}` : ""}\n\`\`\`tsx\n${numbered}\n\`\`\`${imports}`;
  });
  return [...head, "## Candidatos", ...hits].join("\n\n");
}

/** Estimación barata (~4 caracteres por token) para el presupuesto de contexto. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export function compactProfile(profile: string | null): string | null {
  if (!profile) return null;
  const keep = profile
    .split("\n")
    .map((l) => l.replace(/\s+#.*$/, "").trim())
    .filter(
      (l) =>
        l && !l.startsWith("#") && !/:\s*$/.test(l) && !/:\s*unknown$/.test(l),
    );
  return keep.join("\n").slice(0, 700);
}

/**
 * Diff unificado de una sugerencia, listo para revisar o aplicar a mano con
 * `git apply`. Sólo genera texto: nunca toca el repositorio.
 */
import type { SuggestionDto } from "./contracts.ts";

export function buildUnifiedDiff(
  file: string,
  suggestion: SuggestionDto,
): string {
  const added = suggestion.replacement.replace(/\s+$/, "").split("\n");
  const removed = suggestion.original;
  return [
    `--- a/${file}`,
    `+++ b/${file}`,
    `@@ -${suggestion.startLine},${removed.length} +${suggestion.startLine},${added.length} @@`,
    ...removed.map((l) => `-${l}`),
    ...added.map((l) => `+${l}`),
    "",
  ].join("\n");
}

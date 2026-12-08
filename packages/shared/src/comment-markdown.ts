/**
 * Una sola fuente de verdad para el Markdown que se publica en Bitbucket:
 * el servidor lo usa al enviar y la web lo usa para la vista previa, así lo
 * que ves es exactamente lo que se manda.
 */
import { SEVERITY_LABELS, type Severity } from "./categories.ts";
import type { RelatedChangeDto, SuggestionDto } from "./contracts.ts";

export type SuggestionFormat = "suggestion" | "diff";

export interface CommentInput {
  example?: string | null;
  explanation: string;
  file: string;
  inDiff: boolean;
  line: number;
  related?: RelatedChangeDto[];
  ruleId: string;
  ruleTitle: string;
  severity: Severity;
  suggestion: SuggestionDto | null;
}

const BOT_SIGNATURE = "_Revisor RN · skills Scotia Móvil MX_";

export function buildCommentMarkdown(
  input: CommentInput,
  format: SuggestionFormat,
): string {
  const parts: string[] = [];
  parts.push(
    `**[${SEVERITY_LABELS[input.severity].toUpperCase()}] ${input.ruleTitle}**`,
  );
  if (!input.inDiff)
    parts.push(
      `> Línea ${input.line} (fuera de las líneas modificadas por este commit).`,
    );
  parts.push(input.explanation.trim());

  if (input.suggestion) {
    const replacement = input.suggestion.replacement.replace(/\s+$/, "");
    // Bitbucket aplica ```suggestion sobre la línea comentada: si el parche abarca
    // varias líneas se manda como diff para no reemplazar de más.
    const multiLine = input.suggestion.endLine > input.suggestion.startLine;
    if (format === "suggestion" && !multiLine) {
      parts.push(["```suggestion", replacement, "```"].join("\n"));
    } else {
      const removed = input.suggestion.original.map((l) => `-${l}`);
      const added = replacement.split("\n").map((l) => `+${l}`);
      parts.push(
        ["**Cambio sugerido**", "```diff", ...removed, ...added, "```"].join(
          "\n",
        ),
      );
    }
  } else if (input.example && !input.related?.length) {
    parts.push(
      [
        "**Ejemplo correcto según la regla**",
        "```tsx",
        input.example.trim(),
        "```",
      ].join("\n"),
    );
  }
  for (const r of input.related ?? []) {
    parts.push(
      [
        `**También en \`${r.file}\`**${r.note ? ` — ${r.note.trim()}` : ""}`,
        "```ts",
        r.code.replace(/\s+$/, ""),
        "```",
      ].join("\n"),
    );
  }
  parts.push(`Regla: \`${input.ruleId}\` · ${BOT_SIGNATURE}`);
  return parts.join("\n\n");
}

export interface SummaryRow {
  critical: number;
  high: number;
  label: string;
  low: number;
  medium: number;
}

export function buildSummaryMarkdown(
  rows: SummaryRow[],
  commentCount: number,
  shortId: string,
): string {
  const head = [
    "**Revisión automática · Revisor RN**",
    "",
    `${commentCount} comentarios sobre \`${shortId}\` según las skills de arquitectura y calidad.`,
    "",
  ];
  const table = [
    "| Categoría | Crítica | Alta | Media | Baja |",
    "|---|---:|---:|---:|---:|",
    ...rows.map(
      (r) =>
        `| ${r.label} | ${r.critical} | ${r.high} | ${r.medium} | ${r.low} |`,
    ),
  ];
  return [...head, ...table, "", BOT_SIGNATURE].join("\n");
}

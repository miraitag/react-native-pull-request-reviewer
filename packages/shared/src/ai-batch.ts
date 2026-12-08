/**
 * Formato de respuesta que se exige a Copilot (puente o handoff). Respuesta
 * corta y estricta: el Markdown se arma en código, no lo escribe el modelo.
 */
import { z } from "zod";

export const aiFindingResultSchema = z.object({
  explanation: z.string().max(1200),
  id: z.string(),
  related: z
    .array(
      z.object({
        code: z.string().max(4000),
        file: z.string().max(300),
        note: z.string().max(400),
      }),
    )
    .max(4)
    .default([]),
  suggestion: z
    .object({
      endLine: z.number().int().positive(),
      replacement: z.string(),
      startLine: z.number().int().positive(),
    })
    .nullable()
    .default(null),
  title: z.string().max(160).optional(),
  verdict: z.enum(["confirmed", "false_positive"]),
});

export const aiBatchResultSchema = z.object({
  results: z.array(aiFindingResultSchema),
});

export type AiFindingResult = z.infer<typeof aiFindingResultSchema>;
export type AiBatchResult = z.infer<typeof aiBatchResultSchema>;

/** Extrae el primer objeto JSON de un texto (quita ```json … ``` si viene envuelto). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1]! : text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start)
    throw new Error("La respuesta no contiene un objeto JSON.");
  return JSON.parse(candidate.slice(start, end + 1));
}

export function parseAiBatchResult(text: string): AiBatchResult {
  return aiBatchResultSchema.parse(extractJson(text));
}

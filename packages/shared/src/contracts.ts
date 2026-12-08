/**
 * Contrato HTTP entre apps/web y apps/server. Los esquemas zod validan en el
 * servidor (entrada) y los tipos inferidos son los "data models" del front.
 */
import { z } from "zod";
import type { SkillDescriptor } from "./categories.ts";

export const severitySchema = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
/** Id de la skill tal como lo declara su scan.mjs (p. ej. "architecture"); el servidor valida que exista. */
export const skillSchema = z.string().regex(/^[\w-]{1,80}$/);
export const findingStatusSchema = z.enum([
  "pending",
  "accepted",
  "edited",
  "discarded",
]);
export const verdictSchema = z.enum([
  "confirmed",
  "false_positive",
  "unverified",
]);
export const aiModeSchema = z.enum(["deterministic", "handoff", "bridge"]);
export const aiSourceSchema = z.enum([
  "deterministic",
  "handoff",
  "bridge",
  "fixture",
  "cache",
]);
export const reviewStatusSchema = z.enum([
  "scanning",
  "ready",
  "awaiting_ai",
  "published",
  "completed",
  "error",
]);
export const commentTargetSchema = z.enum(["auto", "commit", "pull-request"]);
export const scopeSchema = z.enum(["diff", "diff+importers"]);
/** "changes" = sólo hallazgos en líneas añadidas/modificadas; "files" = archivos completos del PR. */
export const coverageSchema = z.enum(["changes", "files"]);

export type FindingStatus = z.infer<typeof findingStatusSchema>;
export type Verdict = z.infer<typeof verdictSchema>;
export type AiMode = z.infer<typeof aiModeSchema>;
export type AiSource = z.infer<typeof aiSourceSchema>;
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type CommentTarget = z.infer<typeof commentTargetSchema>;
export type ReviewScope = z.infer<typeof scopeSchema>;
export type ReviewCoverage = z.infer<typeof coverageSchema>;

export const suggestionSchema = z.object({
  endLine: z.number().int().positive(),
  /** Líneas originales que reemplaza la sugerencia (para el formato diff). */
  original: z.array(z.string()).default([]),
  replacement: z.string(),
  startLine: z.number().int().positive(),
});
export type SuggestionDto = z.infer<typeof suggestionSchema>;

/** Cambio complementario en otro archivo (p. ej. agregar `toDataModel` al mapper). */
export const relatedChangeSchema = z.object({
  code: z.string().max(4000),
  file: z.string().max(300),
  note: z.string().max(400),
});
export type RelatedChangeDto = z.infer<typeof relatedChangeSchema>;

/** Quién propuso el parche: IA, corrección automática de la regla o la persona revisora. */
export type SuggestionOrigin = "ai" | "rule" | "manual";

export interface FindingDto {
  aiSource: AiSource;
  /** Se marcó como descartado solo: el mismo hallazgo ya se había descartado en este repo. */
  autoDiscarded: boolean;
  categoryId: string;
  commentMarkdown: string;
  edited: boolean;
  /** Ejemplo "Correct" (✅) de la regla. */
  example: string | null;
  explanation: string;
  file: string;
  heuristic: boolean;
  id: string;
  inDiff: boolean;
  /** Viene de una revisión anterior del mismo PR (decisión conservada). */
  inherited: boolean;
  /** Ejemplo "Incorrect" (❌) de la regla. */
  incorrectExample: string | null;
  line: number;
  note: string;
  /** Ya se publicó en Bitbucket (no se vuelve a enviar). */
  published: boolean;
  /** Cambios que la solución necesita en otros archivos. */
  related: RelatedChangeDto[];
  reviewId: string;
  ruleId: string;
  ruleTitle: string;
  severity: z.infer<typeof severitySchema>;
  skill: z.infer<typeof skillSchema>;
  status: FindingStatus;
  suggestion: SuggestionDto | null;
  suggestionOrigin: SuggestionOrigin | null;
  text: string;
  verdict: Verdict;
}

export type StepState = "todo" | "running" | "done" | "error" | "skipped";

export interface StepLogDto {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
}

export interface ReviewStepDto {
  detail: string;
  /** Duración de la etapa (null mientras no termina). */
  durationMs: number | null;
  /** Qué revisar cuando la etapa falla. */
  hint: string | null;
  id: "resolve" | "sync" | "scan" | "context" | "ai" | "save";
  label: string;
  /** Eventos de la etapa (avisos y errores incluidos), más recientes al final. */
  log: StepLogDto[];
  /** 0–100. */
  progress: number;
  state: StepState;
}

export interface ReviewDto {
  additions: number;
  aiMode: AiMode;
  author: string;
  /**
   * Revisión incremental: sólo se analizaron los commits posteriores a esta
   * revisión previa del mismo PR. null = análisis completo.
   */
  baseline: {
    commitId: string;
    inherited: number;
    reviewId: string;
    shortId: string;
  } | null;
  /** Ramas origen → destino (sólo en revisiones de PR). */
  branches: { from: string; to: string } | null;
  commitId: string;
  createdAt: string;
  deletions: number;
  error: string | null;
  filesChanged: number;
  id: string;
  /** "pull-request" = PR completo; "commit" = un solo commit. */
  kind: "commit" | "pull-request";
  message: string;
  project: string;
  pullRequestId: number | null;
  repo: string;
  scope: ReviewScope;
  shortId: string;
  /** Versión de cada skill con la que se escaneó (null = sin versión o revisión antigua). */
  skillVersions: Record<string, string | null>;
  status: ReviewStatus;
  steps: ReviewStepDto[];
  suggestionFormat: "suggestion" | "diff";
  totalFindings: number;
  webUrl: string;
  /** Revisión creada en modo mock (datos de ejemplo). */
  mock: boolean;
}

export interface CategoryStatDto {
  categoryId: string;
  skill: z.infer<typeof skillSchema>;
  bySeverity: Record<z.infer<typeof severitySchema>, number>;
  reviewed: number;
  rules: {
    count: number;
    ruleId: string;
    ruleTitle: string;
    severity: z.infer<typeof severitySchema>;
  }[];
  total: number;
}

export interface ContextStatsDto {
  estimatedTokens: number;
  falsePositives: number;
  maxTokens: number;
  rulesLoaded: number;
  rulesTotal: number;
  snippets: number;
}

export interface ReviewSummaryDto {
  categories: CategoryStatDto[];
  context: ContextStatsDto;
  review: ReviewDto;
}

export interface FileContentDto {
  /** Líneas añadidas/modificadas por el commit en este archivo. */
  addedLines: number[];
  content: string;
  path: string;
}

export const createReviewRequestSchema = z.object({
  commitUrl: z.string().min(1),
  coverage: coverageSchema.default("changes"),
  /** En PR: analizar sólo los commits nuevos desde la última revisión del mismo PR. */
  incremental: z.boolean().default(true),
  scope: scopeSchema.default("diff"),
  /** Ausente = todas las skills encontradas en SKILLS_DIR. */
  skills: z.array(skillSchema).min(1).optional(),
});
export type CreateReviewRequest = z.infer<typeof createReviewRequestSchema>;

/** Borrado del historial: varias revisiones por id, o todas (`all: true`). */
export const deleteReviewsRequestSchema = z.union([
  z.object({ ids: z.array(z.string().min(1)).min(1).max(500) }),
  z.object({ all: z.literal(true) }),
]);
export type DeleteReviewsRequest = z.infer<typeof deleteReviewsRequestSchema>;

export const updateFindingRequestSchema = z.object({
  commentMarkdown: z.string().max(20000).optional(),
  status: findingStatusSchema.optional(),
  /** Parche propuesto por la persona revisora (null = quitarlo). No modifica el repositorio. */
  suggestion: z
    .object({
      endLine: z.number().int().positive(),
      replacement: z.string().max(20000),
      startLine: z.number().int().positive(),
    })
    .refine((s) => s.endLine >= s.startLine, "endLine debe ser ≥ startLine")
    .nullable()
    .optional(),
});
export type UpdateFindingRequest = z.infer<typeof updateFindingRequestSchema>;

export const publishRequestSchema = z.object({
  dryRun: z.boolean().default(false),
  findingIds: z.array(z.string()).min(1),
  includeSummary: z.boolean().default(true),
  target: commentTargetSchema.default("auto"),
});
export type PublishRequest = z.infer<typeof publishRequestSchema>;

export interface PublishPayloadDto {
  body: unknown;
  findingId: string | null;
  url: string;
}

export interface PublishResultDto {
  dryRun: boolean;
  errors: { findingId: string | null; message: string }[];
  payloads: PublishPayloadDto[];
  posted: number;
  target: Exclude<CommentTarget, "auto">;
}

export interface HandoffPacketDto {
  fileName: string;
  findingCount: number;
  prompt: string;
}

export const handoffImportRequestSchema = z.object({ json: z.string().min(2) });

export interface ConfigDto {
  aiMode: AiMode;
  bitbucketBaseUrl: string;
  bridgeUrl: string;
  commentTarget: CommentTarget;
  hasBridgeToken: boolean;
  hasToken: boolean;
  handoffDir: string;
  maxContextTokens: number;
  skills: (SkillDescriptor & {
    found: boolean;
    path: string;
    rules: number;
    translationsMissing: number;
    translationsStale: number;
    version: string | null;
  })[];
  /** Valor de SKILLS_DIR tal como está en .env.local. */
  skillsDir: string;
  snippetRadius: number;
  suggestionFormat: "auto" | "suggestion" | "diff";
  useMock: boolean;
  /** Claves fijadas por variables de la terminal: ganan sobre .env.local y no se pueden cambiar desde la web. */
  shellOverrides: string[];
  workspaceDir: string;
}

/** Decisiones humanas por regla en todas las revisiones (sin heredados ni descartes automáticos). */
export interface RuleStatDto {
  accepted: number;
  discarded: number;
  pending: number;
  ruleId: string;
  ruleTitle: string;
  skill: z.infer<typeof skillSchema>;
}

export const updateConfigRequestSchema = z.record(z.string(), z.string());

export interface ConnectionTestDto {
  bitbucket: { message: string; ok: boolean };
  bridge: { message: string; ok: boolean };
  skills: { message: string; ok: boolean };
}

export interface ApiErrorDto {
  error: string;
  message: string;
}

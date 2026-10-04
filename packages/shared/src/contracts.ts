/**
 * Contrato HTTP entre apps/web y apps/server. Los esquemas zod validan en el
 * servidor (entrada) y los tipos inferidos son los "data models" del front.
 */
import { z } from 'zod';

export const severitySchema = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);
export const skillSchema = z.enum(['architecture', 'code-quality']);
export const findingStatusSchema = z.enum(['pending', 'accepted', 'edited', 'discarded']);
export const verdictSchema = z.enum(['confirmed', 'false_positive', 'unverified']);
export const aiModeSchema = z.enum(['deterministic', 'handoff', 'bridge']);
export const aiSourceSchema = z.enum(['deterministic', 'handoff', 'bridge', 'fixture', 'cache']);
export const reviewStatusSchema = z.enum(['scanning', 'ready', 'awaiting_ai', 'published', 'error']);
export const commentTargetSchema = z.enum(['auto', 'commit', 'pull-request']);
export const scopeSchema = z.enum(['diff', 'diff+importers']);

export type FindingStatus = z.infer<typeof findingStatusSchema>;
export type Verdict = z.infer<typeof verdictSchema>;
export type AiMode = z.infer<typeof aiModeSchema>;
export type AiSource = z.infer<typeof aiSourceSchema>;
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type CommentTarget = z.infer<typeof commentTargetSchema>;
export type ReviewScope = z.infer<typeof scopeSchema>;

export const suggestionSchema = z.object({
  endLine: z.number().int().positive(),
  /** Líneas originales que reemplaza la sugerencia (para el formato diff). */
  original: z.array(z.string()).default([]),
  replacement: z.string(),
  startLine: z.number().int().positive(),
});
export type SuggestionDto = z.infer<typeof suggestionSchema>;

export interface FindingDto {
  aiSource: AiSource;
  categoryId: string;
  commentMarkdown: string;
  edited: boolean;
  /** Ejemplo "Correct" de la regla, cuando no hay parche específico. */
  example: string | null;
  explanation: string;
  file: string;
  heuristic: boolean;
  id: string;
  inDiff: boolean;
  line: number;
  note: string;
  reviewId: string;
  ruleId: string;
  ruleTitle: string;
  severity: z.infer<typeof severitySchema>;
  skill: z.infer<typeof skillSchema>;
  status: FindingStatus;
  suggestion: SuggestionDto | null;
  text: string;
  verdict: Verdict;
}

export type StepState = 'todo' | 'running' | 'done' | 'error' | 'skipped';

export interface ReviewStepDto {
  detail: string;
  id: 'resolve' | 'sync' | 'scan' | 'context' | 'ai' | 'save';
  label: string;
  state: StepState;
}

export interface ReviewDto {
  additions: number;
  aiMode: AiMode;
  author: string;
  commitId: string;
  createdAt: string;
  deletions: number;
  error: string | null;
  filesChanged: number;
  id: string;
  message: string;
  project: string;
  pullRequestId: number | null;
  repo: string;
  scope: ReviewScope;
  shortId: string;
  status: ReviewStatus;
  steps: ReviewStepDto[];
  suggestionFormat: 'suggestion' | 'diff';
  totalFindings: number;
  webUrl: string;
  /** Revisión creada en modo mock (datos de ejemplo). */
  mock: boolean;
}

export interface CategoryStatDto {
  categoryId: string;
  bySeverity: Record<z.infer<typeof severitySchema>, number>;
  reviewed: number;
  rules: { count: number; ruleId: string; severity: z.infer<typeof severitySchema> }[];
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
  scope: scopeSchema.default('diff'),
  skills: z.array(skillSchema).min(1).default(['architecture', 'code-quality']),
});
export type CreateReviewRequest = z.infer<typeof createReviewRequestSchema>;

export const updateFindingRequestSchema = z.object({
  commentMarkdown: z.string().max(20000).optional(),
  status: findingStatusSchema.optional(),
});
export type UpdateFindingRequest = z.infer<typeof updateFindingRequestSchema>;

export const publishRequestSchema = z.object({
  dryRun: z.boolean().default(false),
  findingIds: z.array(z.string()).min(1),
  includeSummary: z.boolean().default(true),
  target: commentTargetSchema.default('auto'),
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
  target: Exclude<CommentTarget, 'auto'>;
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
  skills: { found: boolean; path: string; rules: number; skill: z.infer<typeof skillSchema>; version: string | null }[];
  snippetRadius: number;
  suggestionFormat: 'auto' | 'suggestion' | 'diff';
  useMock: boolean;
  /** Claves fijadas por variables de la terminal: ganan sobre .env.local y no se pueden cambiar desde la web. */
  shellOverrides: string[];
  workspaceDir: string;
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

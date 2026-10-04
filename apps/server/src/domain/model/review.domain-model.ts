import type { AiMode, ReviewScope, ReviewStatus, ReviewStepDto, Severity, SkillId, StepState } from '@rnr/shared';

export interface ChangedFileDomainModel {
  additions: number;
  /** Números de línea (en la versión nueva) añadidos o modificados por el commit. */
  addedLines: number[];
  deletions: number;
  path: string;
  type: 'ADD' | 'MODIFY' | 'DELETE' | 'MOVE' | 'COPY';
}

export interface CommitDomainModel {
  author: string;
  changes: ChangedFileDomainModel[];
  commitId: string;
  message: string;
  parentId: string | null;
  project: string;
  pullRequestId: number | null;
  repo: string;
  shortId: string;
  timestamp: number;
  webUrl: string;
}

export interface ContextStatsDomainModel {
  estimatedTokens: number;
  falsePositives: number;
  rulesLoaded: number;
  rulesTotal: number;
  snippets: number;
}

export interface ReviewDomainModel {
  aiMode: AiMode;
  commit: CommitDomainModel;
  context: ContextStatsDomainModel;
  createdAt: string;
  error: string | null;
  id: string;
  scope: ReviewScope;
  mock?: boolean;
  serverVersion: string | null;
  skills: SkillId[];
  status: ReviewStatus;
  steps: ReviewStepDto[];
}

export const REVIEW_STEPS: { id: ReviewStepDto['id']; label: string }[] = [
  { id: 'resolve', label: 'Resolver commit vía REST API 1.0 (metadatos y diff)' },
  { id: 'sync', label: 'Sincronizar clon local en el commit' },
  { id: 'scan', label: 'Escanear con scan.mjs de las skills (determinista)' },
  { id: 'context', label: 'Armar contexto mínimo (reglas con hits + fragmentos)' },
  { id: 'ai', label: 'Confirmar candidatos y redactar sugerencias' },
  { id: 'save', label: 'Guardar hallazgos para revisión' },
];

export function initialSteps(): ReviewStepDto[] {
  return REVIEW_STEPS.map((s) => ({ ...s, detail: '', state: 'todo' as StepState }));
}

export type { Severity };

import type {
  AiMode,
  ReviewCoverage,
  ReviewScope,
  ReviewStatus,
  ReviewStepDto,
  Severity,
  SkillId,
  StepState,
} from "@rnr/shared";

export interface ChangedFileDomainModel {
  additions: number;
  /** Números de línea (en la versión nueva) añadidos o modificados por el commit. */
  addedLines: number[];
  deletions: number;
  path: string;
  type: "ADD" | "MODIFY" | "DELETE" | "MOVE" | "COPY";
}

export interface CommitDomainModel {
  author: string;
  /** Ramas origen → destino (sólo en revisiones de PR). */
  branches?: { from: string; to: string } | null;
  changes: ChangedFileDomainModel[];
  /** En PR: último commit de la rama origen. */
  commitId: string;
  /** "pull-request" = diff efectivo del PR completo. Ausente en revisiones antiguas (commit). */
  kind?: "commit" | "pull-request";
  /** En PR: título del PR. */
  message: string;
  /** En PR: merge base con la rama destino (base del diff efectivo). */
  parentId: string | null;
  /**
   * Sólo en revisiones incrementales de PR: cambios entre el último commit ya
   * revisado (`since`) y el actual. `changes` sigue siendo el diff completo del PR.
   */
  incremental?: { changes: ChangedFileDomainModel[]; since: string } | null;
  project: string;
  pullRequestId: number | null;
  repo: string;
  shortId: string;
  timestamp: number;
  webUrl: string;
}

/** Indica si la línea fue añadida o modificada en el diff (comentable en línea). */
export const isAddedLine = (
  commit: CommitDomainModel,
  file: string,
  line: number,
) =>
  commit.changes.find((c) => c.path === file)?.addedLines.includes(line) ??
  false;

export interface ContextStatsDomainModel {
  estimatedTokens: number;
  falsePositives: number;
  rulesLoaded: number;
  rulesTotal: number;
  snippets: number;
}

export interface ReviewDomainModel {
  aiMode: AiMode;
  /** Revisión previa del mismo PR de la que parte esta (incremental). */
  baseline?: { commitId: string; inherited: number; reviewId: string } | null;
  commit: CommitDomainModel;
  context: ContextStatsDomainModel;
  coverage?: ReviewCoverage;
  createdAt: string;
  error: string | null;
  id: string;
  scope: ReviewScope;
  mock?: boolean;
  serverVersion: string | null;
  /** Versión de cada skill al escanear (ausente en revisiones antiguas). */
  skillVersions?: Record<SkillId, string | null>;
  skills: SkillId[];
  status: ReviewStatus;
  steps: ReviewStepDto[];
}

export const REVIEW_STEPS: { id: ReviewStepDto["id"]; label: string }[] = [
  {
    id: "resolve",
    label: "Resolver PR o commit vía REST API 1.0 (metadatos y diff)",
  },
  { id: "sync", label: "Sincronizar clon local en el último commit" },
  { id: "scan", label: "Escanear con scan.mjs de las skills (determinista)" },
  {
    id: "context",
    label: "Armar contexto mínimo (reglas con hits + fragmentos)",
  },
  { id: "ai", label: "Confirmar candidatos y redactar sugerencias" },
  { id: "save", label: "Guardar hallazgos para revisión" },
];

export function initialSteps(): ReviewStepDto[] {
  return REVIEW_STEPS.map((s) => ({
    ...s,
    detail: "",
    durationMs: null,
    hint: null,
    log: [],
    progress: 0,
    state: "todo" as StepState,
  }));
}

/** Revisiones guardadas antes de que existiera el progreso por etapa. */
export function normalizeStep(
  s: Partial<ReviewStepDto> & Pick<ReviewStepDto, "id" | "label" | "state">,
): ReviewStepDto {
  return {
    detail: "",
    durationMs: null,
    hint: null,
    log: [],
    progress: s.state === "done" || s.state === "skipped" ? 100 : 0,
    ...s,
  };
}

export type { Severity };

/** Repo de Bitbucket al que pertenecen los descartes recordados. */
export const repoKey = (c: Pick<CommitDomainModel, "project" | "repo">) =>
  `${c.project.toUpperCase()}/${c.repo.toLowerCase()}`;

import type {
  AiSource,
  FindingStatus,
  RelatedChangeDto,
  Severity,
  SkillId,
  SuggestionDto,
  SuggestionOrigin,
  Verdict,
} from "@rnr/shared";

/** Candidato tal cual lo reporta scan.mjs. */
export interface ScanHitDomainModel {
  categoryName: string;
  file: string;
  heuristic: boolean;
  impact: Severity;
  line: number;
  note: string;
  ruleId: string;
  skill: SkillId;
  text: string;
}

export interface FindingDomainModel {
  aiSource: AiSource;
  /** Se marcó descartado al crear la revisión porque ya se había descartado en el repo. */
  autoDiscarded?: boolean;
  categoryId: string;
  /** Markdown escrito por la persona; null = se genera desde los datos. */
  customComment: string | null;
  example: string | null;
  explanation: string;
  file: string;
  heuristic: boolean;
  id: string;
  inDiff: boolean;
  /** Opcional: revisiones guardadas antes de extraer los ejemplos ❌. */
  incorrectExample?: string | null;
  /** Id del hallazgo de la revisión previa del que se heredó la decisión. */
  inheritedFrom?: string | null;
  line: number;
  note: string;
  publishedCommentId: number | null;
  /** Cambios complementarios en otros archivos (mapper, modelo…). */
  related?: RelatedChangeDto[];
  reviewId: string;
  ruleId: string;
  ruleTitle: string;
  severity: Severity;
  skill: SkillId;
  status: FindingStatus;
  suggestion: SuggestionDto | null;
  suggestionOrigin?: SuggestionOrigin | null;
  text: string;
  verdict: Verdict;
}

/**
 * Identidad de un hallazgo para recordar descartes entre revisiones del mismo
 * repo: regla + archivo + línea de código (no el número de línea, que se mueve).
 * Sin texto (hallazgos de archivo) se usa la nota.
 */
export const suppressionKey = (
  f: Pick<FindingDomainModel, "file" | "note" | "ruleId" | "skill" | "text">,
) => `${f.skill}|${f.ruleId}|${f.file}|${f.text.trim() || f.note}`;

import type { AiSource, FindingStatus, Severity, SkillId, SuggestionDto, Verdict } from '@rnr/shared';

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
  categoryId: string;
  /** Markdown escrito por la persona; null = se genera desde los datos. */
  customComment: string | null;
  example: string | null;
  explanation: string;
  file: string;
  heuristic: boolean;
  id: string;
  inDiff: boolean;
  line: number;
  note: string;
  publishedCommentId: number | null;
  reviewId: string;
  ruleId: string;
  ruleTitle: string;
  severity: Severity;
  skill: SkillId;
  status: FindingStatus;
  suggestion: SuggestionDto | null;
  text: string;
  verdict: Verdict;
}

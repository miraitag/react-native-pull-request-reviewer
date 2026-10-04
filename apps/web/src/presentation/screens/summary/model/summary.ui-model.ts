import type { Severity, SkillId } from '@rnr/shared';

export interface CategoryCardUiModel {
  clean: boolean;
  id: string;
  label: string;
  order: string;
  reviewed: number;
  rules: { count: number; ruleId: string }[];
  segments: { severity: Severity; width: string }[];
  total: number;
  worst: Severity | null;
}

export interface SkillGroupUiModel {
  cards: CategoryCardUiModel[];
  skill: SkillId;
  subtitle: string;
  title: string;
  total: number;
}

export interface KpiUiModel {
  label: string;
  sub: string;
  tone: 'default' | 'crit' | 'accent';
  value: string;
}

export interface SummaryUiModel {
  commitLine: string;
  contextRows: { label: string; value: string }[];
  falsePositives: number;
  groups: SkillGroupUiModel[];
  kpis: KpiUiModel[];
  message: string;
  shortId: string;
  tokenPct: number;
  tokenText: string;
  webUrl: string;
}

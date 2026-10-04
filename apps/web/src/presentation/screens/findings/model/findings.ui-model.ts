import type { FindingStatus, Severity, SkillId } from '@rnr/shared';

export interface CategoryNavItemUiModel {
  count: number;
  id: string;
  label: string;
  reviewed: number;
  worst: Severity | null;
}

export interface CategoryNavGroupUiModel {
  items: CategoryNavItemUiModel[];
  skill: SkillId;
  title: string;
}

export interface FindingListItemUiModel {
  id: string;
  location: string;
  severity: Severity;
  status: FindingStatus;
  title: string;
}

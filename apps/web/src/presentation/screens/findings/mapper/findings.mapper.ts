import { CATEGORIES, SEVERITY_ORDER, SKILL_LABELS, categoryRank, type SkillId } from '@rnr/shared';
import type { FindingDomainModel } from '../../../../domain/model/review.domain-model.ts';
import type { CategoryNavGroupUiModel, FindingListItemUiModel } from '../model/findings.ui-model.ts';

const basename = (p: string) => p.split('/').pop() ?? p;

export const FindingsMapper = {
  /** Orden de revisión: categoría (adentro→afuera), severidad, archivo, línea. */
  sort: (xs: FindingDomainModel[]): FindingDomainModel[] =>
    [...xs].sort((a, b) =>
      categoryRank(a.categoryId) - categoryRank(b.categoryId)
      || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
      || a.file.localeCompare(b.file)
      || a.line - b.line),

  toNavGroups: (xs: FindingDomainModel[], skills: SkillId[]): CategoryNavGroupUiModel[] =>
    skills.map((skill) => ({
      items: CATEGORIES.filter((c) => c.skill === skill).map((c) => {
        const items = xs.filter((f) => f.categoryId === c.id);
        const worst = items.reduce<FindingDomainModel['severity'] | null>((w, f) => (w === null || SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[w] ? f.severity : w), null);
        return { count: items.length, id: c.id, label: c.label, reviewed: items.filter((f) => f.status !== 'pending').length, worst };
      }),
      skill,
      title: SKILL_LABELS[skill],
    })),

  toListItem: (f: FindingDomainModel): FindingListItemUiModel => ({
    id: f.id,
    location: `${basename(f.file)}:${f.line}`,
    severity: f.severity,
    status: f.status,
    title: f.note ? f.note.charAt(0).toUpperCase() + f.note.slice(1) : f.ruleTitle,
  }),
};

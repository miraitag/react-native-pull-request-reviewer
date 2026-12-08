import {
  SEVERITY_ORDER,
  categoriesFor,
  categoryRank,
  type SkillDescriptor,
} from '@rnr/shared';
import type { FindingDomainModel } from '../../../../domain/model/review.domain-model.ts';
import type { CategoryNavGroupUiModel, FindingListItemUiModel } from '../model/findings.ui-model.ts';

const basename = (p: string) => p.split('/').pop() ?? p;

export const FindingsMapper = {
  /** Orden de revisión: skill y categoría (según el catálogo), severidad, archivo, línea. */
  sort: (xs: FindingDomainModel[], skills: SkillDescriptor[]): FindingDomainModel[] =>
    [...xs].sort((a, b) =>
      categoryRank(skills, a.skill, a.categoryId) - categoryRank(skills, b.skill, b.categoryId)
      || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
      || a.file.localeCompare(b.file)
      || a.line - b.line),

  /** Skills del catálogo más las que sólo aparecen en hallazgos (revisiones con otra versión). */
  toNavGroups: (xs: FindingDomainModel[], skills: SkillDescriptor[]): CategoryNavGroupUiModel[] =>
    [...new Set([...skills.map((s) => s.skill), ...xs.map((f) => f.skill)])].map((skill) => {
      const mine = xs.filter((f) => f.skill === skill);
      return {
        items: categoriesFor(skills, skill, mine.map((f) => f.categoryId)).map((c) => {
          const items = mine.filter((f) => f.categoryId === c.id);
          const worst = items.reduce<FindingDomainModel['severity'] | null>((w, f) => (w === null || SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[w] ? f.severity : w), null);
          return { count: items.length, id: c.id, label: c.label, reviewed: items.filter((f) => f.status !== 'pending').length, worst };
        }),
        skill,
        title: skills.find((s) => s.skill === skill)?.label ?? skill,
      };
    }),

  toListItem: (f: FindingDomainModel): FindingListItemUiModel => ({
    id: f.id,
    location: `${basename(f.file)}:${f.line}`,
    severity: f.severity,
    status: f.status,
    title: f.note ? f.note.charAt(0).toUpperCase() + f.note.slice(1) : f.ruleTitle,
  }),
};

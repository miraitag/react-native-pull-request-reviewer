import { CATEGORIES, SEVERITY_ORDER, SKILL_LABELS, type Severity, type SkillId } from '@rnr/shared';
import type { ReviewSummaryDomainModel } from '../../../../domain/model/review.domain-model.ts';
import type { CategoryCardUiModel, SummaryUiModel } from '../model/summary.ui-model.ts';

const SEVERITIES: Severity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const k = (n: number) => `${(n / 1000).toFixed(1)}k`;

export const SummaryMapper = {
  toUiModel: (s: ReviewSummaryDomainModel): SummaryUiModel => {
    const r = s.review;
    const all = s.categories;
    const total = all.reduce((n, c) => n + c.total, 0);
    const reviewed = all.reduce((n, c) => n + c.reviewed, 0);
    const sev = (x: Severity) => all.reduce((n, c) => n + c.bySeverity[x], 0);

    const groups = (Object.keys(SKILL_LABELS) as SkillId[])
      .map((skill) => {
        const cards: CategoryCardUiModel[] = CATEGORIES.filter((c) => c.skill === skill)
          .map((c) => {
            const stat = all.find((x) => x.categoryId === c.id);
            if (!stat) return null;
            const worst = SEVERITIES.find((x) => stat.bySeverity[x] > 0) ?? null;
            return {
              clean: stat.total === 0,
              id: c.id,
              label: c.label,
              order: String(c.order).padStart(2, '0'),
              reviewed: stat.reviewed,
              rules: [...stat.rules].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count).map(({ count, ruleId }) => ({ count, ruleId })),
              segments: SEVERITIES.filter((x) => stat.bySeverity[x] > 0).map((x) => ({ severity: x, width: `${(stat.bySeverity[x] / stat.total) * 100}%` })),
              total: stat.total,
              worst,
            };
          })
          .filter((c): c is CategoryCardUiModel => c !== null);
        const groupTotal = cards.reduce((n, c) => n + c.total, 0);
        return {
          cards,
          skill,
          subtitle: skill === 'architecture' ? `${groupTotal} hallazgos · orden de adentro hacia afuera` : `${groupTotal} hallazgos · React / React Native`,
          title: skill === 'architecture' ? 'Arquitectura (Clean Architecture)' : SKILL_LABELS[skill],
          total: groupTotal,
        };
      })
      .filter((g) => g.cards.length > 0);

    const c = s.context;
    return {
      commitLine: `${r.author || '—'} · ${r.project}/${r.repo}${r.pullRequestId !== null ? ` · PR #${r.pullRequestId}` : ''} · ${r.filesChanged} archivos · +${r.additions} −${r.deletions}`,
      contextRows: [
        { label: `Reglas con hits (${c.rulesLoaded} de ${c.rulesTotal})`, value: String(c.rulesLoaded) },
        { label: 'Fragmentos de código enviados', value: String(c.snippets) },
        { label: 'Modo de IA', value: r.aiMode },
        { label: 'Formato de sugerencia', value: r.suggestionFormat },
      ],
      falsePositives: c.falsePositives,
      groups,
      kpis: [
        { label: 'Hallazgos confirmados', sub: `${c.falsePositives} falsos positivos descartados`, tone: 'default', value: String(total) },
        { label: 'Críticos', sub: 'atiéndelos primero', tone: 'crit', value: String(sev('CRITICAL')) },
        { label: 'Altos / Medios', sub: `${sev('LOW')} bajos`, tone: 'default', value: `${sev('HIGH')} / ${sev('MEDIUM')}` },
        { label: 'Revisados por ti', sub: 'nada se envía sin tu aprobación', tone: 'accent', value: `${reviewed} / ${total}` },
      ],
      message: r.message,
      shortId: r.shortId,
      tokenPct: Math.min(100, (c.estimatedTokens / c.maxTokens) * 100),
      tokenText: `${k(c.estimatedTokens)} / ${k(c.maxTokens)}`,
      webUrl: r.webUrl,
    };
  },
};

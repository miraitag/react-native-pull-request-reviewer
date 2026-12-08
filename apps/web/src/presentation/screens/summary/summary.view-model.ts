import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDependencies } from '../../../core/di/dependencies.provider.tsx';
import { useAppConfig } from '../../../core/config/app-config.provider.tsx';
import type { ReviewSummaryDomainModel } from '../../../domain/model/review.domain-model.ts';
import { SummaryMapper } from './mapper/summary.mapper.ts';
import type { SummaryUiModel } from './model/summary.ui-model.ts';

export const useSummaryScreenViewModel = (reviewId: string) => {
  const { reviewGateway } = useDependencies();
  const skills = useAppConfig().config?.skills;
  const [data, setData] = useState<ReviewSummaryDomainModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hideClean, setHideClean] = useState(false);

  const load = useCallback(async () => {
    const r = await reviewGateway.getSummary(reviewId);
    if (r.ok) setData(r.value);
    else setError(r.error.message);
  }, [reviewGateway, reviewId]);

  useEffect(() => { void load(); }, [load]);

  const ui = useMemo<SummaryUiModel | null>(() => {
    if (!data) return null;
    const model = SummaryMapper.toUiModel(data, skills ?? []);
    return hideClean ? { ...model, groups: model.groups.map((g) => ({ ...g, cards: g.cards.filter((c) => !c.clean) })) } : model;
  }, [data, hideClean, skills]);

  const toggleClean = useCallback(() => setHideClean((v) => !v), []);

  return { error, hideClean, reload: load, toggleClean, ui };
};

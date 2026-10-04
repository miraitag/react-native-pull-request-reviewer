import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CommentTarget } from '@rnr/shared';
import { useDependencies } from '../../../core/di/dependencies.provider.tsx';
import type { FindingDomainModel, PublishResultDomainModel, ReviewDomainModel } from '../../../domain/model/review.domain-model.ts';

export interface PublishFileGroupUiModel {
  items: (FindingDomainModel & { included: boolean })[];
  path: string;
}

export const usePublishScreenViewModel = (reviewId: string) => {
  const { reviewGateway } = useDependencies();
  const [review, setReview] = useState<ReviewDomainModel | null>(null);
  const [findings, setFindings] = useState<FindingDomainModel[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<CommentTarget>('auto');
  const [includeSummary, setIncludeSummary] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<PublishResultDomainModel | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [s, f] = await Promise.all([reviewGateway.getSummary(reviewId), reviewGateway.getFindings(reviewId)]);
      if (s.ok) setReview(s.value.review); else setError(s.error.message);
      if (f.ok) setFindings(f.value); else setError(f.error.message);
    })();
  }, [reviewGateway, reviewId]);

  const approved = useMemo(() => findings.filter((f) => f.status === 'accepted' || f.status === 'edited'), [findings]);
  const counts = useMemo(() => ({
    accepted: findings.filter((f) => f.status === 'accepted').length,
    discarded: findings.filter((f) => f.status === 'discarded').length,
    edited: findings.filter((f) => f.status === 'edited').length,
    pending: findings.filter((f) => f.status === 'pending').length,
  }), [findings]);

  const groups = useMemo<PublishFileGroupUiModel[]>(() => {
    const map = new Map<string, PublishFileGroupUiModel>();
    for (const f of approved) {
      const g = map.get(f.file) ?? { items: [], path: f.file };
      g.items.push({ ...f, included: !excluded.has(f.id) });
      map.set(f.file, g);
    }
    return [...map.values()].map((g) => ({ ...g, items: g.items.sort((a, b) => a.line - b.line) }));
  }, [approved, excluded]);

  const selectedIds = approved.filter((f) => !excluded.has(f.id)).map((f) => f.id);

  const toggle = useCallback((id: string) => {
    setExcluded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setResult(null);
  }, []);

  const send = useCallback(async () => {
    if (!selectedIds.length) return;
    setSending(true);
    setError(null);
    const r = await reviewGateway.publish(reviewId, { dryRun, findingIds: selectedIds, includeSummary, target });
    setSending(false);
    if (r.ok) setResult(r.value); else setError(r.error.message);
  }, [dryRun, includeSummary, reviewGateway, reviewId, selectedIds, target]);

  const resolvedTarget = target === 'auto' ? (review?.pullRequestId != null ? `PR #${review.pullRequestId}` : 'commit') : target === 'pull-request' ? `PR #${review?.pullRequestId ?? '—'}` : 'commit';

  return {
    counts, dryRun, error, groups, includeSummary, result, resolvedTarget, review, selectedCount: selectedIds.length, send, sending,
    setDryRun: (v: boolean) => { setDryRun(v); setResult(null); }, setIncludeSummary, setTarget: (t: CommentTarget) => { setTarget(t); setResult(null); }, target, toggle,
  };
};

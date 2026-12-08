import { useCallback, useEffect, useMemo, useState } from "react";
import { buildFileWebUrl, type CommentTarget } from "@rnr/shared";
import { useDependencies } from "../../../core/di/dependencies.provider.tsx";
import type {
  FindingDomainModel,
  PublishResultDomainModel,
  ReviewDomainModel,
} from "../../../domain/model/review.domain-model.ts";

export interface PublishFileGroupUiModel {
  items: (FindingDomainModel & { included: boolean })[];
  path: string;
}

export const usePublishScreenViewModel = (reviewId: string) => {
  const { reviewGateway } = useDependencies();
  const [review, setReview] = useState<ReviewDomainModel | null>(null);
  const [findings, setFindings] = useState<FindingDomainModel[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<CommentTarget>("auto");
  const [includeSummary, setIncludeSummary] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<PublishResultDomainModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<PublishResultDomainModel | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [s, f] = await Promise.all([
        reviewGateway.getSummary(reviewId),
        reviewGateway.getFindings(reviewId),
      ]);
      if (s.ok) setReview(s.value.review);
      else setError(s.error.message);
      if (f.ok) setFindings(f.value);
      else setError(f.error.message);
    })();
  }, [reviewGateway, reviewId]);

  const approved = useMemo(
    () =>
      findings.filter(
        (f) =>
          !f.published && (f.status === "accepted" || f.status === "edited"),
      ),
    [findings],
  );
  const counts = useMemo(
    () => ({
      accepted: findings.filter((f) => f.status === "accepted").length,
      discarded: findings.filter((f) => f.status === "discarded").length,
      edited: findings.filter((f) => f.status === "edited").length,
      pending: findings.filter((f) => f.status === "pending").length,
      published: findings.filter((f) => f.published).length,
    }),
    [findings],
  );

  const groups = useMemo<PublishFileGroupUiModel[]>(() => {
    const map = new Map<string, PublishFileGroupUiModel>();
    for (const f of approved) {
      const g = map.get(f.file) ?? { items: [], path: f.file };
      g.items.push({ ...f, included: !excluded.has(f.id) });
      map.set(f.file, g);
    }
    return [...map.values()].map((g) => ({
      ...g,
      items: g.items.sort((a, b) => a.line - b.line),
    }));
  }, [approved, excluded]);

  const selectedIds = approved
    .filter((f) => !excluded.has(f.id))
    .map((f) => f.id);

  const toggle = useCallback((id: string) => {
    setExcluded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setResult(null);
  }, []);

  const send = useCallback(async () => {
    if (!selectedIds.length || sending) return;
    setSending(true);
    setError(null);
    setSendError(null);
    const r = await reviewGateway.publish(reviewId, {
      dryRun,
      findingIds: selectedIds,
      includeSummary,
      target,
    });
    setSending(false);
    if (!r.ok) {
      setSendError(r.error.message);
      return;
    }
    setResult(r.value);
    if (!r.value.dryRun) {
      setNotice(r.value);
      if (!r.value.errors.length)
        setReview((rv) => (rv ? { ...rv, status: "published" } : rv));
    }
  }, [
    dryRun,
    includeSummary,
    reviewGateway,
    reviewId,
    selectedIds,
    sending,
    target,
  ]);

  const toggleCompleted = useCallback(async () => {
    if (!review) return;
    setSendError(null);
    const r = await reviewGateway.setCompleted(
      reviewId,
      review.status !== "completed",
    );
    if (r.ok) setReview(r.value);
    else setSendError(r.error.message);
  }, [review, reviewGateway, reviewId]);

  const resolvedTarget =
    review?.kind === "pull-request"
      ? `PR #${review.pullRequestId}`
      : target === "auto"
        ? review?.pullRequestId != null
          ? `PR #${review.pullRequestId}`
          : "commit"
        : target === "pull-request"
          ? `PR #${review?.pullRequestId ?? "—"}`
          : "commit";

  return {
    closeNotice: () => setNotice(null),
    closeSendError: () => setSendError(null),
    canComplete:
      selectedIds.length === 0 &&
      (review?.status === "ready" || review?.status === "completed"),
    completed: review?.status === "completed",
    toggleCompleted,
    counts,
    dryRun,
    error,
    notice,
    published: review?.status === "published",
    fileUrl: (path: string, line?: number) =>
      review
        ? buildFileWebUrl(review.webUrl, review.commitId, path, line)
        : null,
    groups,
    includeSummary,
    result,
    resolvedTarget,
    review,
    selectedCount: selectedIds.length,
    send,
    sendError,
    sending,
    setDryRun: (v: boolean) => {
      setDryRun(v);
      setResult(null);
    },
    setIncludeSummary,
    setTarget: (t: CommentTarget) => {
      setTarget(t);
      setResult(null);
    },
    target,
    toggle,
  };
};

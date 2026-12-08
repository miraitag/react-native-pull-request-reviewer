import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  parseCommitUrl,
  type ReviewCoverage,
  type ReviewScope,
  type SkillId,
} from "@rnr/shared";
import { useDependencies } from "../../../core/di/dependencies.provider.tsx";
import { useAppConfig } from "../../../core/config/app-config.provider.tsx";
import type { ReviewDomainModel } from "../../../domain/model/review.domain-model.ts";

const POLL_MS = 900;

const reviewLabel = (r: ReviewDomainModel) =>
  r.kind === "pull-request"
    ? `PR #${r.pullRequestId} @ ${r.shortId}`
    : `Commit @ ${r.shortId}`;

const prKey = (r: ReviewDomainModel) =>
  `${r.project.toUpperCase()}/${r.repo.toLowerCase()}#${r.pullRequestId}`;

export const useNewReviewScreenViewModel = () => {
  const { reviewGateway } = useDependencies();
  const { config } = useAppConfig();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  // null = sin tocar: todas las skills que el servidor encontró.
  const [pickedSkills, setSkills] = useState<SkillId[] | null>(null);
  const availableSkills = useMemo(() => config?.skills ?? [], [config]);
  const skills = useMemo(
    () => pickedSkills ?? availableSkills.map((s) => s.skill),
    [availableSkills, pickedSkills],
  );
  const [scope, setScope] = useState<ReviewScope>("diff");
  const [coverage, setCoverage] = useState<ReviewCoverage>("changes");
  const [incremental, setIncremental] = useState(true);
  const [running, setRunning] = useState<ReviewDomainModel | null>(null);
  const [recent, setRecent] = useState<ReviewDomainModel[]>([]);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const mock = config?.useMock ?? false;
  const parsed = useMemo(() => parseCommitUrl(url), [url]);
  /** Última revisión terminada del mismo PR (lo que el servidor usará de base). */
  const previousPrReview = useMemo(
    () =>
      parsed && parsed.commitId === null
        ? (recent.find(
            (r) =>
              r.kind === "pull-request" &&
              r.pullRequestId === parsed.pullRequestId &&
              r.project.toUpperCase() === parsed.project.toUpperCase() &&
              r.repo.toLowerCase() === parsed.repo.toLowerCase() &&
              (r.status === "ready" ||
                r.status === "published" ||
                r.status === "completed" ||
                r.status === "awaiting_ai"),
          ) ?? null)
        : null,
    [parsed, recent],
  );
  /** Motivo por el que no se puede analizar (null = se puede). */
  const blocker = !config
    ? "Conectando con el servidor local…"
    : !mock && !config.hasToken
      ? "Falta PR_REVIEWER_BITBUCKET_TOKEN para usar Bitbucket real."
      : null;
  const canSubmit =
    !!config &&
    (mock || (config.hasToken && parsed !== null)) &&
    skills.length > 0 &&
    !running;

  const loadRecent = useCallback(async () => {
    const r = await reviewGateway.list();
    if (r.ok) setRecent(r.value);
  }, [reviewGateway]);

  useEffect(() => {
    void loadRecent();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      // Una petición en vuelo no debe reprogramar el polling tras desmontar.
      timer.current = -1;
    };
  }, [loadRecent]);

  const poll = useCallback(
    (id: string) => {
      timer.current = window.setTimeout(async () => {
        const r = await reviewGateway.getSummary(id);
        if (timer.current === -1) return;
        if (!r.ok) {
          setError(r.error.message);
          setRunning(null);
          return;
        }
        setRunning(r.value.review);
        if (r.value.review.status === "scanning") poll(id);
        else void loadRecent();
      }, POLL_MS);
    },
    [loadRecent, reviewGateway],
  );

  const submit = useCallback(async () => {
    setError(null);
    const r = await reviewGateway.create({
      commitUrl: mock ? url || "mock" : url,
      coverage,
      incremental,
      scope,
      skills,
    });
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setRunning(r.value);
    poll(r.value.id);
  }, [coverage, incremental, mock, poll, reviewGateway, scope, skills, url]);

  const toggleSkill = useCallback(
    (skill: SkillId) =>
      setSkills(
        skills.includes(skill)
          ? skills.filter((s) => s !== skill)
          : [...skills, skill],
      ),
    [skills],
  );

  const openReview = useCallback(
    (id: string) => navigate(`/reviews/${id}`),
    [navigate],
  );
  const dismissRun = useCallback(() => setRunning(null), []);

  // ── Historial: borrado individual, múltiple o total ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [historyNotice, setHistoryNotice] = useState<{
    text: string;
    tone: "error" | "ok";
  } | null>(null);
  /** Las revisiones en curso no se pueden borrar (el proceso las volvería a guardar). */
  const deletable = useMemo(
    () => recent.filter((r) => r.status !== "scanning").map((r) => r.id),
    [recent],
  );
  const allSelected =
    deletable.length > 0 && deletable.every((id) => selected.has(id));

  const toggleSelected = useCallback((id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);
  const toggleSelectAll = useCallback(() => {
    setSelected(allSelected ? new Set() : new Set(deletable));
  }, [allSelected, deletable]);

  const removeReviews = useCallback(
    async (ids: string[] | "all", question: string) => {
      if (!window.confirm(question)) return;
      setDeleting(true);
      setHistoryNotice(null);
      try {
        const r = await reviewGateway.removeMany(
          ids === "all" ? { all: true } : { ids },
        );
        if (!r.ok) {
          setHistoryNotice({
            text: `No se pudo borrar el historial: ${r.error.message}`,
            tone: "error",
          });
          return;
        }
        const { deleted, skipped } = r.value;
        setHistoryNotice({
          text: `${deleted} ${deleted === 1 ? "revisión eliminada" : "revisiones eliminadas"}${skipped ? ` · ${skipped} en curso o inexistentes se conservaron` : ""}.`,
          tone: "ok",
        });
        if (
          running &&
          (ids === "all" || ids.includes(running.id)) &&
          running.status !== "scanning"
        )
          setRunning(null);
        setSelected(new Set());
        await loadRecent();
      } finally {
        setDeleting(false);
      }
    },
    [loadRecent, reviewGateway, running],
  );

  const deleteOne = useCallback(
    (r: ReviewDomainModel) =>
      void removeReviews(
        [r.id],
        `¿Eliminar la revisión ${reviewLabel(r)} (${r.project}/${r.repo}) y sus hallazgos? No se puede deshacer.`,
      ),
    [removeReviews],
  );
  const deleteSelected = useCallback(
    () =>
      void removeReviews(
        [...selected],
        `¿Eliminar ${selected.size} ${selected.size === 1 ? "revisión seleccionada" : "revisiones seleccionadas"} y sus hallazgos? No se puede deshacer.`,
      ),
    [removeReviews, selected],
  );

  /** Promedio de las etapas (omitidas cuentan como completas). */
  const overallProgress = running
    ? Math.round(
        running.steps.reduce(
          (n, s) => n + (s.state === "skipped" ? 100 : s.progress),
          0,
        ) / running.steps.length,
      )
    : 0;

  /**
   * Historial agrupado por PR: el PR con la revisión más reciente va primero y,
   * dentro de cada PR, de la más nueva a la más vieja. Cada corrida lleva su
   * número dentro del PR (1 = la primera).
   */
  const { grouped, isLaterRun, runOf } = useMemo(() => {
    const keyOf = (r: ReviewDomainModel) =>
      r.kind === "pull-request" ? prKey(r) : `commit:${r.id}`;
    const byKey = new Map<string, ReviewDomainModel[]>();
    for (const r of recent)
      byKey.set(keyOf(r), [...(byKey.get(keyOf(r)) ?? []), r]);
    const time = (r: ReviewDomainModel) => r.createdAtDate.getTime();
    const groups = [...byKey.values()]
      .map((list) => [...list].sort((a, b) => time(b) - time(a)))
      .sort((a, b) => time(b[0]!) - time(a[0]!));
    const runs = new Map<string, string>();
    const later = new Set<string>();
    for (const list of groups)
      if (list.length > 1)
        list.forEach((r, i) => {
          runs.set(r.id, `${list.length - i} de ${list.length}`);
          if (i > 0) later.add(r.id);
        });
    return {
      grouped: groups.flat(),
      // corridas anteriores del mismo PR: van pegadas a la más reciente
      isLaterRun: (r: ReviewDomainModel) => later.has(r.id),
      runOf: (r: ReviewDomainModel) => runs.get(r.id) ?? null,
    };
  }, [recent]);

  return {
    allSelected,
    runOf,
    blocker,
    canSubmit,
    deleteOne,
    deleteSelected,
    deleting,
    dismissRun,
    error,
    historyNotice,
    isLaterRun,
    mock,
    openReview,
    overallProgress,
    parsed,
    incremental,
    previousPrReview,
    setIncremental,
    recent: grouped,
    reviewLabel,
    running,
    coverage,
    setCoverage,
    scope,
    selected,
    setScope,
    setUrl,
    availableSkills,
    skills,
    submit,
    toggleSelectAll,
    toggleSelected,
    toggleSkill,
    url,
  };
};

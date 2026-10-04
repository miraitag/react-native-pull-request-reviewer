import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parseCommitUrl, type ReviewScope, type SkillId } from '@rnr/shared';
import { useDependencies } from '../../../core/di/dependencies.provider.tsx';
import { useAppConfig } from '../../../core/config/app-config.provider.tsx';
import type { ReviewDomainModel } from '../../../domain/model/review.domain-model.ts';

const POLL_MS = 900;

export const useNewReviewScreenViewModel = () => {
  const { reviewGateway } = useDependencies();
  const { config } = useAppConfig();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [skills, setSkills] = useState<SkillId[]>(['architecture', 'code-quality']);
  const [scope, setScope] = useState<ReviewScope>('diff');
  const [running, setRunning] = useState<ReviewDomainModel | null>(null);
  const [recent, setRecent] = useState<ReviewDomainModel[]>([]);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const mock = config?.useMock ?? false;
  const parsed = useMemo(() => parseCommitUrl(url), [url]);
  /** Motivo por el que no se puede analizar (null = se puede). */
  const blocker = !config ? 'Conectando con el servidor local…' : !mock && !config.hasToken ? 'Falta BITBUCKET_TOKEN para usar Bitbucket real.' : null;
  const canSubmit = !!config && (mock || (config.hasToken && parsed !== null)) && skills.length > 0 && !running;

  const loadRecent = useCallback(async () => {
    const r = await reviewGateway.list();
    if (r.ok) setRecent(r.value);
  }, [reviewGateway]);

  useEffect(() => {
    void loadRecent();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [loadRecent]);

  const poll = useCallback((id: string) => {
    timer.current = window.setTimeout(async () => {
      const r = await reviewGateway.getSummary(id);
      if (!r.ok) { setError(r.error.message); setRunning(null); return; }
      setRunning(r.value.review);
      if (r.value.review.status === 'scanning') poll(id);
      else void loadRecent();
    }, POLL_MS);
  }, [loadRecent, reviewGateway]);

  const submit = useCallback(async () => {
    setError(null);
    const r = await reviewGateway.create({ commitUrl: mock ? url || 'mock' : url, scope, skills });
    if (!r.ok) { setError(r.error.message); return; }
    setRunning(r.value);
    poll(r.value.id);
  }, [mock, poll, reviewGateway, scope, skills, url]);

  const toggleSkill = useCallback((skill: SkillId) => {
    setSkills((xs) => (xs.includes(skill) ? xs.filter((s) => s !== skill) : [...xs, skill]));
  }, []);

  const openReview = useCallback((id: string) => navigate(`/reviews/${id}`), [navigate]);
  const dismissRun = useCallback(() => setRunning(null), []);

  return { blocker, canSubmit, dismissRun, error, mock, openReview, parsed, recent, running, scope, setScope, setUrl, skills, submit, toggleSkill, url };
};

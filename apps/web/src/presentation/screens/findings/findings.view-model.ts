import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FindingStatus } from '@rnr/shared';
import { useDependencies } from '../../../core/di/dependencies.provider.tsx';
import type { FileDomainModel, FindingDomainModel, ReviewDomainModel } from '../../../domain/model/review.domain-model.ts';
import { FindingsMapper } from './mapper/findings.mapper.ts';

export type FindingTab = 'code' | 'bitbucket' | 'markdown';
const CONTEXT_LINES = 12;

export const useFindingsScreenViewModel = (reviewId: string) => {
  const { reviewGateway } = useDependencies();
  const [params, setParams] = useSearchParams();
  const showFalsePositives = params.get('fp') === '1';

  const [review, setReview] = useState<ReviewDomainModel | null>(null);
  const [findings, setFindings] = useState<FindingDomainModel[]>([]);
  const [files, setFiles] = useState<Record<string, FileDomainModel>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<FindingTab>('code');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [fullFile, setFullFile] = useState(false);
  const loadingFiles = useRef(new Set<string>());

  const load = useCallback(async () => {
    setLoading(true);
    const [s, f] = await Promise.all([reviewGateway.getSummary(reviewId), reviewGateway.getFindings(reviewId, showFalsePositives)]);
    if (s.ok) setReview(s.value.review); else setError(s.error.message);
    if (f.ok) setFindings(FindingsMapper.sort(showFalsePositives ? f.value.filter((x) => x.verdict === 'false_positive') : f.value));
    else setError(f.error.message);
    setLoading(false);
  }, [reviewGateway, reviewId, showFalsePositives]);

  useEffect(() => { void load(); }, [load]);

  // ── Selección (persistida en la URL para poder compartir/recargar) ──
  const catParam = params.get('cat');
  const selected = useMemo(() => {
    const byId = findings.find((f) => f.id === params.get('f'));
    if (byId) return byId;
    return findings.find((f) => !catParam || f.categoryId === catParam) ?? findings[0] ?? null;
  }, [catParam, findings, params]);
  const currentCategory = selected?.categoryId ?? catParam ?? null;

  const select = useCallback((f: FindingDomainModel) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set('f', f.id); n.set('cat', f.categoryId); return n; }, { replace: true });
    setEditing(false);
    setFullFile(false);
  }, [setParams]);

  const selectCategory = useCallback((categoryId: string) => {
    const first = findings.find((f) => f.categoryId === categoryId);
    if (first) select(first);
  }, [findings, select]);

  const index = selected ? findings.findIndex((f) => f.id === selected.id) : -1;
  const goTo = useCallback((delta: number) => {
    const next = findings[index + delta];
    if (next) select(next);
  }, [findings, index, select]);

  // ── Archivo del hallazgo (bajo demanda, en caché) ──
  useEffect(() => {
    if (!selected || files[selected.file] || loadingFiles.current.has(selected.file)) return;
    loadingFiles.current.add(selected.file);
    void reviewGateway.getFile(reviewId, selected.file).then((r) => {
      loadingFiles.current.delete(selected.file);
      if (r.ok) setFiles((m) => ({ ...m, [r.value.path]: r.value }));
      else setError(r.error.message);
    });
  }, [files, reviewGateway, reviewId, selected]);

  const file = selected ? files[selected.file] ?? null : null;
  const codeWindow = useMemo(() => {
    if (!selected || !file) return null;
    const hitEnd = Math.max(selected.line, selected.suggestion?.endLine ?? 0);
    const hitStart = Math.min(selected.line, selected.suggestion?.startLine ?? selected.line);
    const hitLines = new Set<number>();
    for (let n = hitStart; n <= hitEnd; n++) hitLines.add(n);
    return fullFile
      ? { afterLine: hitEnd, from: 1, hitLines, to: file.lines.length }
      : { afterLine: hitEnd, from: Math.max(1, hitStart - CONTEXT_LINES), hitLines, to: Math.min(file.lines.length, hitEnd + CONTEXT_LINES) };
  }, [file, fullFile, selected]);

  // ── Acciones ──
  const replace = useCallback((f: FindingDomainModel) => setFindings((xs) => xs.map((x) => (x.id === f.id ? f : x))), []);

  const setStatus = useCallback(async (status: FindingStatus, advance = true) => {
    if (!selected) return;
    setBusy(status);
    const r = await reviewGateway.updateFinding(selected.id, { status });
    setBusy(null);
    if (!r.ok) { setError(r.error.message); return; }
    replace(r.value);
    if (advance) {
      const next = findings.slice(index + 1).find((f) => f.status === 'pending') ?? findings.find((f) => f.status === 'pending' && f.id !== selected.id);
      if (next) select(next);
    }
  }, [findings, index, replace, reviewGateway, select, selected]);

  const startEdit = useCallback(() => {
    if (!selected) return;
    setDraft(selected.commentMarkdown);
    setEditing(true);
  }, [selected]);

  const saveEdit = useCallback(async () => {
    if (!selected) return;
    setBusy('save');
    const r = await reviewGateway.updateFinding(selected.id, { commentMarkdown: draft });
    setBusy(null);
    if (!r.ok) { setError(r.error.message); return; }
    replace(r.value);
    setEditing(false);
    setTab('bitbucket');
  }, [draft, replace, reviewGateway, selected]);

  const resetComment = useCallback(async () => {
    if (!selected) return;
    const r = await reviewGateway.updateFinding(selected.id, { commentMarkdown: '' });
    if (r.ok) { replace(r.value); setEditing(false); } else setError(r.error.message);
  }, [replace, reviewGateway, selected]);

  const generate = useCallback(async (instruction?: string) => {
    if (!selected) return;
    setBusy('ai');
    const r = await reviewGateway.generateSuggestion(selected.id, instruction);
    setBusy(null);
    if (r.ok) replace(r.value); else setError(r.error.message);
  }, [replace, reviewGateway, selected]);

  // ── Atajos de teclado: J/K navegar, A aceptar, E editar, D descartar ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (editing || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (e.key === 'j') goTo(1);
      else if (e.key === 'k') goTo(-1);
      else if (e.key === 'a') void setStatus('accepted');
      else if (e.key === 'd') void setStatus('discarded');
      else if (e.key === 'e') { e.preventDefault(); startEdit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, goTo, setStatus, startEdit]);

  const navGroups = useMemo(() => FindingsMapper.toNavGroups(findings, ['architecture', 'code-quality']), [findings]);
  const listItems = useMemo(() => findings.filter((f) => f.categoryId === currentCategory).map(FindingsMapper.toListItem), [currentCategory, findings]);
  const reviewed = findings.filter((f) => f.status !== 'pending').length;

  return {
    busy, cancelEdit: () => setEditing(false), clearError: () => setError(null), currentCategory, draft, editing, error, file, findings, fullFile,
    generate, goTo, index, listItems, loading, navGroups, reload: load, resetComment, review, reviewed, saveEdit, select, selectCategory,
    selected, setDraft, setStatus, setTab, showFalsePositives, startEdit, tab, toggleFullFile: () => setFullFile((v) => !v), codeWindow,
  };
};

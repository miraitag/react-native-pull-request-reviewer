import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../../shared/components/app-shell.tsx';
import { strings } from '../../values/strings.ts';
import { useNewReviewScreenViewModel } from './new-review.view-model.ts';

const STEP_MARK = { done: '✓', error: '!', running: '•', skipped: '–', todo: '' } as const;

export const NewReviewScreen = () => {
  const vm = useNewReviewScreenViewModel();
  const onSubmit = (e: FormEvent) => { e.preventDefault(); void vm.submit(); };

  return (
    <AppShell>
      <main className="page narrow">
        <section className="hero stack">
          <span className="eyebrow">Auditoría de commit</span>
          <h1>Revisa un commit contra las skills de arquitectura y calidad</h1>
          <p className="muted">
            Pega la URL del commit. El escáner local de tus skills detecta candidatos sin gastar tokens; Copilot sólo confirma y redacta la sugerencia. Nada se publica en Bitbucket hasta que lo apruebes.
          </p>
        </section>

        <form className="card card-pad stack" onSubmit={onSubmit}>
          <label htmlFor="commit-url" className="label">URL del commit en Bitbucket</label>
          <div className="row">
            <input
              id="commit-url"
              className="input mono"
              style={{ flex: '1 1 480px' }}
              type="url"
              placeholder="https://bitbucket.agile.bns/projects/KEY/repos/repo/commits/<hash>"
              value={vm.url}
              onChange={(e) => vm.setUrl(e.target.value)}
              autoComplete="off"
            />
            <button type="submit" className="btn primary lg" disabled={!vm.canSubmit}>Analizar commit</button>
          </div>
          <div className="row small muted">
            {vm.parsed ? (
              <span>
                Detectado: proyecto <b className="mono">{vm.parsed.project}</b> · repo <b className="mono">{vm.parsed.repo}</b> · commit <b className="mono">{vm.parsed.commitId.slice(0, 7)}</b>
                {vm.parsed.pullRequestId !== null && <> · PR <b>#{vm.parsed.pullRequestId}</b></>}
              </span>
            ) : vm.url ? (
              <span style={{ color: 'var(--crit)' }}>No parece una URL de commit (…/projects/KEY/repos/repo/commits/hash).</span>
            ) : (
              <span>También acepta URL de commit dentro de un PR y el atajo KEY/repo@hash.</span>
            )}
            {vm.mock
              ? <span className="pill high">Modo mock: cualquier URL usa el commit de ejemplo · <Link to="/settings">cambiar</Link></span>
              : <span className="pill accepted">Bitbucket real</span>}
          </div>

          <div className="grid-3">
            <fieldset className="fieldset">
              <legend>Skills a aplicar</legend>
              <label className="check"><input type="checkbox" checked={vm.skills.includes('architecture')} onChange={() => vm.toggleSkill('architecture')} />Arquitectura</label>
              <label className="check"><input type="checkbox" checked={vm.skills.includes('code-quality')} onChange={() => vm.toggleSkill('code-quality')} />Calidad de código</label>
            </fieldset>
            <fieldset className="fieldset">
              <legend>Alcance</legend>
              <label className="check"><input type="radio" name="scope" checked={vm.scope === 'diff'} onChange={() => vm.setScope('diff')} />Archivos del commit</label>
              <label className="check"><input type="radio" name="scope" checked={vm.scope === 'diff+importers'} onChange={() => vm.setScope('diff+importers')} />Commit + firmas importadas</label>
            </fieldset>
            <fieldset className="fieldset">
              <legend>Contexto del proyecto</legend>
              <span className="small">Clon local del repo en el commit exacto: el escáner ve el árbol completo y lee <span className="mono">.scotia-audit/profile.md</span>.</span>
            </fieldset>
          </div>
          {vm.blocker && <div className="alert info" role="status">{vm.blocker} <Link to="/settings">Ir a Configuración</Link></div>}
          {vm.error && <div className="alert error" role="alert">{vm.error}</div>}
        </form>

        {vm.running && (
          <section className="card card-pad stack" aria-live="polite" aria-label="Progreso del análisis">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: 17 }}>Analizando <span className="mono">{vm.running.shortId}</span>{vm.running.message && <span className="muted" style={{ fontWeight: 400 }}> · {vm.running.message}</span>}</h2>
              <span className="pill">{strings.reviewStatus[vm.running.status]}</span>
            </div>
            <ol className="steps">
              {vm.running.steps.map((s) => (
                <li key={s.id}>
                  <span className={`step-mark ${s.state}`} aria-hidden="true">{STEP_MARK[s.state]}</span>
                  <span style={{ flex: 1 }}>
                    <span style={{ color: s.state === 'todo' ? 'var(--muted)' : undefined }}>{s.label}</span>
                    {s.detail && <span className="small muted mono" style={{ display: 'block', wordBreak: 'break-word' }}>{s.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
            {vm.running.status !== 'scanning' && (
              <div className="row">
                {vm.running.status !== 'error' && <button type="button" className="btn primary" onClick={() => vm.openReview(vm.running!.id)}>Ver resumen de hallazgos ({vm.running.totalFindings})</button>}
                <button type="button" className="btn ghost" onClick={vm.dismissRun}>Cerrar</button>
              </div>
            )}
          </section>
        )}

        <section className="stack" aria-label="Revisiones recientes">
          <h2 style={{ fontSize: 17 }}>Revisiones recientes</h2>
          {vm.recent.length === 0 ? (
            <div className="card empty">Aún no hay revisiones. {vm.mock ? 'Pulsa "Analizar commit" para usar el commit de ejemplo.' : 'Pega una URL de commit para empezar.'}</div>
          ) : (
            <div className="card table-wrap">
              <table className="table">
                <thead><tr><th>Commit</th><th>Repositorio</th><th>Autor</th><th>Hallazgos</th><th>Estado</th><th>Fecha</th></tr></thead>
                <tbody>
                  {vm.recent.map((r) => (
                    <tr key={r.id} className="clickable" onClick={() => vm.openReview(r.id)}>
                      <td><Link to={`/reviews/${r.id}`} className="mono" onClick={(e) => e.stopPropagation()}>{r.shortId}</Link>{r.mock && <span className="pill high" style={{ marginLeft: 8 }}>mock</span>}</td>
                      <td>{r.project}/{r.repo}</td>
                      <td className="muted">{r.author || '—'}</td>
                      <td><b>{r.totalFindings}</b></td>
                      <td><span className={`pill ${r.status === 'published' ? 'accepted' : r.status === 'error' ? 'crit' : 'edited'}`}>{strings.reviewStatus[r.status]}</span></td>
                      <td className="muted">{r.createdAtDate.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
};

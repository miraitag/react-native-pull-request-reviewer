import { Link, useParams } from 'react-router-dom';
import { AppShell } from '../../shared/components/app-shell.tsx';
import { SeverityDot, StatusBadge } from '../../shared/components/badges.tsx';
import { ExternalIcon } from '../../shared/components/icons.tsx';
import { MarkdownPreview } from '../../shared/components/markdown-preview.tsx';
import { usePublishScreenViewModel } from './publish.view-model.ts';

export const PublishScreen = () => {
  const { id = '' } = useParams();
  const vm = usePublishScreenViewModel(id);
  const firstPayload = vm.result?.payloads[0];

  return (
    <AppShell>
      <main className="page">
        <div className="stack" style={{ gap: 6 }}>
          <h1 style={{ fontSize: 28 }}>Revisión final antes de enviar a Bitbucket</h1>
          <p className="muted" style={{ margin: 0 }}>
            Commit <span className="mono" style={{ color: 'var(--text)' }}>{vm.review?.shortId}</span> · sólo se envían los hallazgos aceptados o editados que estén marcados. Lo descartado queda guardado localmente.
          </p>
        </div>
        {vm.error && <div className="alert error" role="alert">{vm.error}</div>}

        <div className="two-col">
          <section className="main" aria-label="Comentarios por archivo" style={{ gap: 14 }}>
            <div className="row">
              <span className="pill accepted">{vm.counts.accepted} aceptados</span>
              <span className="pill edited">{vm.counts.edited} editados</span>
              <span className="pill discarded">{vm.counts.discarded} descartados</span>
              <span className="pill pending">{vm.counts.pending} pendientes</span>
              {vm.counts.pending > 0 && <Link className="small" to={`/reviews/${id}/findings`}>Terminar de revisar</Link>}
            </div>
            {vm.groups.length === 0 && <div className="card empty">Todavía no hay hallazgos aprobados. Acepta o edita hallazgos en <Link to={`/reviews/${id}/findings`}>Hallazgos</Link>.</div>}
            {vm.groups.map((g) => (
              <div key={g.path} className="card">
                <div className="file-group-head">
                  <span className="mono" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={g.path}>{g.path}</span>
                  <span className="muted">{g.items.length} comentarios</span>
                </div>
                {g.items.map((f) => (
                  <div key={f.id} className={`pub-row${f.included ? '' : ' off'}`}>
                    <input type="checkbox" checked={f.included} onChange={() => vm.toggle(f.id)} aria-label={`Incluir comentario de la línea ${f.line}`} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
                    <span className="mono xsmall muted" style={{ width: 44 }}>L{f.line}</span>
                    <SeverityDot severity={f.severity} />
                    <span style={{ flex: 1, minWidth: 0 }}>{f.ruleTitle}{!f.inDiff && <span className="xsmall muted"> · comentario de archivo</span>}</span>
                    <StatusBadge status={f.status} />
                    <Link className="small" to={`/reviews/${id}/findings?f=${f.id}`}>Abrir</Link>
                  </div>
                ))}
              </div>
            ))}
          </section>

          <aside className="aside" aria-label="Opciones de envío">
            <div className="card card-pad stack">
              <h2 style={{ fontSize: 16 }}>Destino</h2>
              <label className="check"><input type="radio" name="target" checked={vm.target === 'auto'} onChange={() => vm.setTarget('auto')} />Automático (PR si existe, si no commit)</label>
              <label className="check"><input type="radio" name="target" checked={vm.target === 'commit'} onChange={() => vm.setTarget('commit')} />Comentarios sobre el commit</label>
              <label className="check"><input type="radio" name="target" checked={vm.target === 'pull-request'} onChange={() => vm.setTarget('pull-request')} disabled={vm.review?.pullRequestId == null} />Pull request {vm.review?.pullRequestId != null ? `#${vm.review.pullRequestId}` : '(no encontrado)'}</label>
              <span className="xsmall muted">Se enviará a: <b>{vm.resolvedTarget}</b> · formato <span className="mono">{vm.review?.suggestionFormat}</span></span>
              <label className="check"><input type="checkbox" checked={vm.includeSummary} onChange={(e) => vm.setIncludeSummary(e.target.checked)} />Publicar comentario de resumen</label>
              <label className="check"><input type="checkbox" checked={vm.dryRun} onChange={(e) => vm.setDryRun(e.target.checked)} />Modo prueba (muestra el payload, no envía)</label>
            </div>
            <button type="button" className="btn primary lg" onClick={() => void vm.send()} disabled={!vm.selectedCount || vm.sending}>
              {vm.sending ? <span className="spinner" /> : null}
              {vm.dryRun ? `Simular envío de ${vm.selectedCount} comentarios` : `Enviar ${vm.selectedCount} comentarios a Bitbucket`}
            </button>

            {vm.result && (
              <div className="stack">
                <div className={`alert ${vm.result.errors.length ? 'error' : 'ok'}`} role="status">
                  {vm.result.dryRun
                    ? `Simulación: ${vm.result.payloads.length} payloads hacia ${vm.result.target === 'pull-request' ? 'el PR' : 'el commit'}. Nada se envió.`
                    : `${vm.result.posted} comentarios publicados${vm.result.errors.length ? ` · ${vm.result.errors.length} con error` : ''}.`}
                  {vm.result.errors.map((e, i) => <div key={i} className="small">{e.message}</div>)}
                  {!vm.result.dryRun && vm.review && <div><a href={vm.review.webUrl} target="_blank" rel="noreferrer">Abrir en Bitbucket <ExternalIcon /></a></div>}
                </div>
                {firstPayload && (
                  <div className="card">
                    <div className="file-group-head"><span className="mono" style={{ flex: 1, wordBreak: 'break-all' }}>POST {firstPayload.url.replace(/^https?:\/\/[^/]+/, '')}</span></div>
                    <div className="bb-comment"><span className="avatar">RN</span><MarkdownPreview source={(firstPayload.body as { text: string }).text} /></div>
                    <pre className="payload mono">{JSON.stringify(vm.result.payloads.map((p) => p.body), null, 2)}</pre>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>
    </AppShell>
  );
};

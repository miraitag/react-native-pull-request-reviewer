import { Link, useParams } from 'react-router-dom';
import { findCategory, SKILL_LABELS } from '@rnr/shared';
import { useAppConfig } from '../../../core/config/app-config.provider.tsx';
import { AppShell } from '../../shared/components/app-shell.tsx';
import { SeverityBadge } from '../../shared/components/badges.tsx';
import { CodeView } from '../../shared/components/code-view.tsx';
import { ChevronLeft, ChevronRight, FileIcon } from '../../shared/components/icons.tsx';
import { CategoryNav } from './components/category-nav.tsx';
import { FindingCard } from './components/finding-card.tsx';
import { FindingList } from './components/finding-list.tsx';
import { HandoffPanel } from './components/handoff-panel.tsx';
import { useFindingsScreenViewModel } from './findings.view-model.ts';

export const FindingsScreen = () => {
  const { id = '' } = useParams();
  const vm = useFindingsScreenViewModel(id);
  const mock = useAppConfig().config?.useMock ?? false;

  const f = vm.selected;
  const total = vm.findings.length;
  const progress = total ? (vm.reviewed / total) * 100 : 0;

  const header = (
    <>
      <span className="small muted"><b style={{ color: 'var(--text)' }}>{vm.reviewed}</b> de {total} revisados</span>
      <div className="progress" style={{ width: 120 }}><span style={{ width: `${progress}%` }} /></div>
      <Link className="btn" to={`/reviews/${id}/publish`}>Ir a envío</Link>
    </>
  );

  return (
    <AppShell headerExtra={header}>
      {vm.error && <div className="alert error" role="alert" style={{ margin: '12px 24px' }}>{vm.error} <button type="button" className="btn ghost" onClick={vm.clearError}>Cerrar</button></div>}
      {vm.loading && !total ? (
        <div className="empty"><span className="spinner" style={{ display: 'inline-block' }} /> Cargando hallazgos…</div>
      ) : !total ? (
        <div className="page narrow"><div className="card empty">{vm.showFalsePositives ? 'No hay falsos positivos.' : 'Este commit no tiene hallazgos.'} <Link to={`/reviews/${id}`}>Volver al resumen</Link></div></div>
      ) : (
        <div className="workbench">
          <CategoryNav groups={vm.navGroups} current={vm.currentCategory} onSelect={vm.selectCategory} />

          <main className="wb-main">
            {vm.review?.aiMode === 'handoff' && !vm.showFalsePositives && <HandoffPanel reviewId={id} mock={mock} onImported={vm.reload} />}
            {vm.showFalsePositives && <div className="alert info">Mostrando sólo falsos positivos descartados por la IA. <Link to={`/reviews/${id}/findings`}>Ver hallazgos</Link></div>}

            {f && (
              <>
                <div className="row">
                  <SeverityBadge severity={f.severity} />
                  <span className="mono small muted">{f.ruleId}</span>
                  <span className="xsmall muted">· {SKILL_LABELS[f.skill]} · {findCategory(f.categoryId)?.label}</span>
                  <div className="spacer" />
                  <button type="button" className="btn icon-btn" onClick={() => vm.goTo(-1)} disabled={vm.index <= 0} aria-label="Hallazgo anterior"><ChevronLeft /></button>
                  <span className="small muted mono">{vm.index + 1} / {total}</span>
                  <button type="button" className="btn icon-btn" onClick={() => vm.goTo(1)} disabled={vm.index >= total - 1} aria-label="Hallazgo siguiente"><ChevronRight /></button>
                </div>
                <h1 style={{ fontSize: 21 }}>{f.ruleTitle}</h1>

                <div className="code-frame">
                  <div className="code-head">
                    <FileIcon />
                    <span className="path" title={f.file}>{f.file}</span>
                    <span className="muted">línea {f.line}</span>
                    <button type="button" className="btn ghost" style={{ minHeight: 30 }} onClick={vm.toggleFullFile}>{vm.fullFile ? 'Ver fragmento' : 'Ver archivo completo'}</button>
                  </div>
                  {vm.file && vm.codeWindow ? (
                    <>
                      {vm.codeWindow.from > 1 && <div className="code-gap">… {vm.codeWindow.from - 1} líneas arriba</div>}
                      <CodeView
                        lines={vm.file.lines}
                        addedLines={vm.file.addedLines}
                        hitLines={vm.codeWindow.hitLines}
                        from={vm.codeWindow.from}
                        to={vm.codeWindow.to}
                        afterLine={vm.codeWindow.afterLine}
                        slot={
                          <FindingCard
                            aiMode={vm.review?.aiMode ?? 'deterministic'}
                            busy={vm.busy}
                            draft={vm.draft}
                            editing={vm.editing}
                            finding={f}
                            tab={vm.tab}
                            onAccept={() => void vm.setStatus('accepted')}
                            onDiscard={() => void vm.setStatus('discarded')}
                            onPending={() => void vm.setStatus('pending', false)}
                            onEdit={vm.startEdit}
                            onCancelEdit={vm.cancelEdit}
                            onSave={() => void vm.saveEdit()}
                            onReset={() => void vm.resetComment()}
                            onDraft={vm.setDraft}
                            onGenerate={(i) => void vm.generate(i)}
                            onTab={vm.setTab}
                          />
                        }
                      />
                      {vm.codeWindow.to < vm.file.lines.length && <div className="code-gap">… {vm.file.lines.length - vm.codeWindow.to} líneas abajo</div>}
                    </>
                  ) : (
                    <div className="empty"><span className="spinner" style={{ display: 'inline-block' }} /></div>
                  )}
                </div>
                <p className="xsmall muted" style={{ margin: 0 }}>La barra verde a la izquierda marca líneas añadidas o modificadas por el commit; la línea resaltada es la del hallazgo.</p>
              </>
            )}
          </main>

          <FindingList
            categoryId={vm.currentCategory}
            items={vm.listItems}
            selectedId={f?.id ?? null}
            onSelect={(fid) => { const x = vm.findings.find((y) => y.id === fid); if (x) vm.select(x); }}
          />
        </div>
      )}
    </AppShell>
  );
};

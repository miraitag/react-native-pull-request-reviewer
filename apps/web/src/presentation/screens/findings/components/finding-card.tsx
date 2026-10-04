/**
 * Tarjeta del hallazgo insertada debajo de la línea: explicación, parche
 * sugerido, vista exacta de cómo se verá en Bitbucket, Markdown editable y
 * acciones de revisión.
 */
import { useState } from 'react';
import type { AiMode } from '@rnr/shared';
import type { FindingDomainModel } from '../../../../domain/model/review.domain-model.ts';
import { StatusBadge } from '../../../shared/components/badges.tsx';
import { SparkIcon } from '../../../shared/components/icons.tsx';
import { MarkdownPreview } from '../../../shared/components/markdown-preview.tsx';
import { strings } from '../../../values/strings.ts';
import type { FindingTab } from '../findings.view-model.ts';

interface FindingCardProps {
  aiMode: AiMode;
  busy: string | null;
  draft: string;
  editing: boolean;
  finding: FindingDomainModel;
  onAccept: () => void;
  onCancelEdit: () => void;
  onDiscard: () => void;
  onDraft: (v: string) => void;
  onEdit: () => void;
  onGenerate: (instruction?: string) => void;
  onPending: () => void;
  onReset: () => void;
  onSave: () => void;
  onTab: (t: FindingTab) => void;
  tab: FindingTab;
}

const TABS: { id: FindingTab; label: string }[] = [
  { id: 'code', label: 'Cambio sugerido' },
  { id: 'bitbucket', label: 'Vista en Bitbucket' },
  { id: 'markdown', label: 'Markdown' },
];

export const FindingCard = (p: FindingCardProps) => {
  const f = p.finding;
  const [instruction, setInstruction] = useState('');
  const canAi = p.aiMode === 'bridge';

  return (
    <section className="inline-card" aria-label="Hallazgo en línea">
      <div className="stack" style={{ padding: '14px 16px', gap: 8 }}>
        <p style={{ margin: 0 }}>{f.explanation}</p>
        <div className="row xsmall muted">
          <span className="mono">{f.ruleId}</span>
          <span>· {strings.verdict[f.verdict]}</span>
          <span>· {strings.aiSource[f.aiSource]}</span>
          {f.heuristic && <span>· heurístico</span>}
          {!f.inDiff && <span className="pill high">fuera de las líneas del commit</span>}
          {f.edited && <span className="pill edited">comentario editado</span>}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Vista de la sugerencia">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" className="tab" aria-selected={p.tab === t.id && !p.editing} onClick={() => { p.onCancelEdit(); p.onTab(t.id); }}>{t.label}</button>
        ))}
      </div>

      {p.editing ? (
        <div className="stack" style={{ padding: '12px 16px' }}>
          <label htmlFor="draft" className="label">Editar comentario (Markdown que se enviará a Bitbucket)</label>
          <textarea id="draft" className="textarea" rows={12} value={p.draft} onChange={(e) => p.onDraft(e.target.value)} autoFocus />
          <div className="row">
            <button type="button" className="btn primary" onClick={p.onSave} disabled={p.busy === 'save'}>Guardar cambios</button>
            <button type="button" className="btn" onClick={p.onCancelEdit}>{strings.common.cancel}</button>
            {f.edited && <button type="button" className="btn ghost" onClick={p.onReset}>Volver al comentario automático</button>}
          </div>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div className="xsmall muted" style={{ padding: '6px 12px', borderBottom: '1px solid var(--line)' }}>Vista previa en vivo</div>
            <div className="bb-comment"><span className="avatar">RN</span><MarkdownPreview source={p.draft} /></div>
          </div>
        </div>
      ) : (
        <>
          {p.tab === 'code' && (
            f.suggestion ? (
              <div className="diff" aria-label="Diff sugerido">
                {f.suggestion.original.map((l, i) => (
                  <div key={`o${i}`} className="diff-line del"><span className="ln">{f.suggestion!.startLine + i}</span><span className="sign">-</span><span className="src">{l || ' '}</span></div>
                ))}
                {f.suggestion.replacement.split('\n').map((l, i) => (
                  <div key={`n${i}`} className="diff-line add"><span className="ln" /><span className="sign">+</span><span className="src">{l || ' '}</span></div>
                ))}
              </div>
            ) : (
              <div className="stack" style={{ padding: '12px 16px' }}>
                <span className="small muted">Sin parche específico para este código. {f.example ? 'Se incluirá el ejemplo correcto de la regla:' : ''}</span>
                {f.example && <pre className="diff" style={{ margin: 0, padding: '8px 12px', borderRadius: 8 }}>{f.example}</pre>}
              </div>
            )
          )}
          {p.tab === 'bitbucket' && (
            <div className="bb-comment">
              <span className="avatar">RN</span>
              <div className="stack" style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <span className="small"><b>Revisor RN</b> <span className="muted">comentó en {f.file.split('/').pop()} · línea {f.line}</span></span>
                <MarkdownPreview source={f.commentMarkdown} />
              </div>
            </div>
          )}
          {p.tab === 'markdown' && <pre className="mono" style={{ margin: 0, padding: '12px 16px', fontSize: 12.5, whiteSpace: 'pre-wrap', background: 'var(--code-bg)' }}>{f.commentMarkdown}</pre>}
        </>
      )}

      {canAi && !p.editing && (
        <div className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
          <label htmlFor="ai-instr" className="sr-only">Instrucción para Copilot</label>
          <input id="ai-instr" className="input" style={{ flex: '1 1 260px', minHeight: 40 }} placeholder="Instrucción opcional para Copilot (ej. usa el mapper existente)" value={instruction} onChange={(e) => setInstruction(e.target.value)} />
          <button type="button" className="btn" onClick={() => p.onGenerate(instruction || undefined)} disabled={p.busy === 'ai'}>
            {p.busy === 'ai' ? <span className="spinner" /> : <SparkIcon />} {f.suggestion ? 'Regenerar con Copilot' : 'Generar con Copilot'}
          </button>
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn success" onClick={p.onAccept} disabled={!!p.busy}>Aceptar</button>
        <button type="button" className="btn" onClick={p.onEdit} disabled={p.editing}>Editar</button>
        <button type="button" className="btn" onClick={p.onDiscard} disabled={!!p.busy}>Descartar</button>
        {f.status !== 'pending' && <button type="button" className="btn ghost" onClick={p.onPending}>Marcar pendiente</button>}
        <div className="spacer" />
        <StatusBadge status={f.status} />
      </div>
    </section>
  );
};

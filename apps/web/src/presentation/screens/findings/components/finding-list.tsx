import { findCategory } from '@rnr/shared';
import { SeverityDot, StatusBadge } from '../../../shared/components/badges.tsx';
import type { FindingListItemUiModel } from '../model/findings.ui-model.ts';

interface FindingListProps {
  categoryId: string | null;
  items: FindingListItemUiModel[];
  onSelect: (id: string) => void;
  selectedId: string | null;
}

export const FindingList = ({ categoryId, items, onSelect, selectedId }: FindingListProps) => (
  <aside aria-label="Hallazgos de la categoría" className="wb-list">
    <div className="row" style={{ alignItems: 'baseline', padding: '0 4px' }}>
      <h2 style={{ fontSize: 15, flex: 1 }}>{categoryId ? findCategory(categoryId)?.label : 'Hallazgos'}</h2>
      <span className="xsmall muted">{items.length} hallazgos</span>
    </div>
    {items.map((x) => (
      <button key={x.id} type="button" className={`f-item${x.id === selectedId ? ' active' : ''}`} onClick={() => onSelect(x.id)} aria-current={x.id === selectedId ? 'true' : undefined}>
        <span className="row" style={{ width: '100%', flexWrap: 'nowrap', gap: 8 }}>
          <SeverityDot severity={x.severity} />
          <span className="title">{x.title}</span>
        </span>
        <span className="xsmall muted mono">{x.location}</span>
        <StatusBadge status={x.status} />
      </button>
    ))}
    <div className="xsmall muted" style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      Atajos: <span className="kbd">J</span>/<span className="kbd">K</span> siguiente/anterior · <span className="kbd">A</span> aceptar · <span className="kbd">E</span> editar · <span className="kbd">D</span> descartar
    </div>
  </aside>
);

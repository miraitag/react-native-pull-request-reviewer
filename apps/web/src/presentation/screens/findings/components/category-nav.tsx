import { SeverityDot } from '../../../shared/components/badges.tsx';
import type { CategoryNavGroupUiModel } from '../model/findings.ui-model.ts';

interface CategoryNavProps {
  current: string | null;
  groups: CategoryNavGroupUiModel[];
  onSelect: (categoryId: string) => void;
}

export const CategoryNav = ({ current, groups, onSelect }: CategoryNavProps) => (
  <nav aria-label="Categorías" className="wb-nav">
    {groups.map((g) => (
      <div key={g.skill} className="stack" style={{ gap: 2 }}>
        <span className="group-title">{g.title}</span>
        {g.items.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`cat-btn${c.id === current ? ' active' : ''}`}
            disabled={c.count === 0}
            aria-current={c.id === current ? 'true' : undefined}
            onClick={() => onSelect(c.id)}
          >
            <SeverityDot severity={c.worst} />
            <span style={{ flex: 1 }}>{c.label}</span>
            <span className="count">{c.count ? `${c.reviewed}/${c.count}` : '—'}</span>
          </button>
        ))}
      </div>
    ))}
  </nav>
);

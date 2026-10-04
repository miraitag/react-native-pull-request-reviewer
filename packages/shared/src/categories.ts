/**
 * Catálogo de categorías de ambas skills. El orden de arquitectura es el que
 * piden las skills (de adentro hacia afuera) para que los renombres caigan una vez.
 * `scannerName` es el texto exacto que imprime `scan.mjs` en la columna CATEGORY.
 */
export type SkillId = 'architecture' | 'code-quality';
export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface CategoryDescriptor {
  id: string;
  label: string;
  order: number;
  scannerName: string;
  skill: SkillId;
}

export const CATEGORIES: readonly CategoryDescriptor[] = [
  { id: 'names', label: 'Nombres', order: 1, scannerName: 'Names', skill: 'architecture' },
  { id: 'domain', label: 'Dominio', order: 2, scannerName: 'Domain', skill: 'architecture' },
  { id: 'data', label: 'Datos', order: 3, scannerName: 'Data', skill: 'architecture' },
  { id: 'presentation', label: 'Presentación', order: 4, scannerName: 'Presentation', skill: 'architecture' },
  { id: 'structure', label: 'Estructura de presentación', order: 5, scannerName: 'Presentation structure', skill: 'architecture' },
  { id: 'public', label: 'API pública', order: 6, scannerName: 'Public', skill: 'architecture' },
  { id: 'components', label: 'Componentes', order: 1, scannerName: 'Components', skill: 'code-quality' },
  { id: 'ts', label: 'TypeScript', order: 2, scannerName: 'TypeScript', skill: 'code-quality' },
  { id: 'state', label: 'Estado y Hooks', order: 3, scannerName: 'State and Hooks', skill: 'code-quality' },
  { id: 'styles', label: 'Estilos', order: 4, scannerName: 'Styles', skill: 'code-quality' },
  { id: 'lists', label: 'Listas', order: 5, scannerName: 'Lists', skill: 'code-quality' },
  { id: 'perf', label: 'Performance', order: 6, scannerName: 'Performance', skill: 'code-quality' },
  { id: 'api', label: 'APIs y datos', order: 7, scannerName: 'APIs and Data', skill: 'code-quality' },
  { id: 'nav', label: 'Navegación', order: 8, scannerName: 'Navigation', skill: 'code-quality' },
  { id: 'anim', label: 'Animaciones', order: 9, scannerName: 'Animations', skill: 'code-quality' },
  { id: 'conv', label: 'Convenciones', order: 10, scannerName: 'Conventions', skill: 'code-quality' },
];

export const SKILL_LABELS: Record<SkillId, string> = {
  architecture: 'Arquitectura',
  'code-quality': 'Calidad de código',
};

export const SEVERITY_ORDER: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export const SEVERITY_LABELS: Record<Severity, string> = {
  CRITICAL: 'Crítica',
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baja',
};

export function findCategoryByScannerName(skill: SkillId, scannerName: string): CategoryDescriptor | undefined {
  const name = scannerName.trim().toLowerCase();
  return CATEGORIES.find((c) => c.skill === skill && c.scannerName.toLowerCase() === name);
}

export function findCategory(id: string): CategoryDescriptor | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

/** Orden global de navegación: arquitectura (adentro→afuera) y luego calidad. */
export function categoryRank(id: string): number {
  const c = findCategory(id);
  if (!c) return 999;
  return (c.skill === 'architecture' ? 0 : 100) + c.order;
}

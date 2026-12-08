/**
 * Catálogo de skills y categorías. Ya no está fijo en código: el servidor lo
 * descubre en SKILLS_DIR (scan.mjs + rules/_sections.md) y lo entrega en
 * /api/config. Aquí sólo viven los tipos y las búsquedas sobre ese catálogo.
 */
export type SkillId = string;
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export interface CategoryDescriptor {
  id: string;
  label: string;
  order: number;
  /** Texto exacto que imprime `scan.mjs` en la columna CATEGORY. */
  scannerName: string;
}

export interface SkillDescriptor {
  /** En el orden de revisión que define la skill en `_sections.md`. */
  categories: CategoryDescriptor[];
  label: string;
  skill: SkillId;
  /** Texto corto bajo el título en el Resumen (opcional, del catálogo de traducciones). */
  subtitle: string | null;
}

export const SEVERITY_ORDER: Record<Severity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  CRITICAL: "Crítica",
  HIGH: "Alta",
  MEDIUM: "Media",
  LOW: "Baja",
};

export function skillLabel(skills: SkillDescriptor[], skill: SkillId): string {
  return skills.find((s) => s.skill === skill)?.label ?? skill;
}

/**
 * Categoría de una skill. Las que ya no están en el catálogo (revisiones hechas
 * con otra versión de la skill) se muestran con su id al final.
 */
export function resolveCategory(
  skills: SkillDescriptor[],
  skill: SkillId,
  id: string,
): CategoryDescriptor {
  return (
    skills.find((s) => s.skill === skill)?.categories.find((c) => c.id === id) ?? {
      id,
      label: id,
      order: 999,
      scannerName: id,
    }
  );
}

/** Categorías a mostrar: las del catálogo más las que sólo existen en los hallazgos. */
export function categoriesFor(
  skills: SkillDescriptor[],
  skill: SkillId,
  findingCategoryIds: Iterable<string>,
): CategoryDescriptor[] {
  const known = skills.find((s) => s.skill === skill)?.categories ?? [];
  const extra = [...new Set(findingCategoryIds)]
    .filter((id) => !known.some((c) => c.id === id))
    .map((id) => resolveCategory(skills, skill, id));
  return [...known, ...extra];
}

/** Orden global de navegación: skills en orden de catálogo y, dentro, el de `_sections.md`. */
export function categoryRank(
  skills: SkillDescriptor[],
  skill: SkillId,
  id: string,
): number {
  const i = skills.findIndex((s) => s.skill === skill);
  return (i < 0 ? skills.length : i) * 1000 + resolveCategory(skills, skill, id).order;
}

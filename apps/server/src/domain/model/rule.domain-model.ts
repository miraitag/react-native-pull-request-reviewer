import type { Severity, SkillDescriptor, SkillId } from "@rnr/shared";

export interface RuleDomainModel {
  /** Primer bloque de código "Correct" de la regla (recortado). */
  correctExample: string | null;
  /** Extracto compacto para la IA: resumen + Incorrect/Correct, con tope de caracteres. */
  excerpt: string;
  id: string;
  impact: Severity;
  /** Primer bloque "Incorrect" (❌) de la regla (recortado). */
  incorrectExample: string | null;
  skill: SkillId;
  summary: string;
  title: string;
}

/** Skill descubierta en SKILLS_DIR: etiqueta y categorías (de _sections.md) más su estado. */
export interface SkillInfoDomainModel extends SkillDescriptor {
  found: boolean;
  path: string;
  rules: number;
  scannerPath: string;
  /** Reglas sin traducción al español (se muestran en inglés). */
  translationsMissing: string[];
  /** Reglas cuyo texto en inglés cambió desde que se tradujeron. */
  translationsStale: string[];
  version: string | null;
}

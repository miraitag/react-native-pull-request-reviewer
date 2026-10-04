import type { Severity, SkillId } from '@rnr/shared';

export interface RuleDomainModel {
  /** Primer bloque de código "Correct" de la regla (recortado). */
  correctExample: string | null;
  /** Extracto compacto para la IA: resumen + Incorrect/Correct, con tope de caracteres. */
  excerpt: string;
  id: string;
  impact: Severity;
  skill: SkillId;
  summary: string;
  title: string;
}

export interface SkillInfoDomainModel {
  found: boolean;
  path: string;
  rules: number;
  scannerPath: string;
  skill: SkillId;
  version: string | null;
}

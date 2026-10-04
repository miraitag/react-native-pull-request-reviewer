/**
 * Parser de la salida de texto de scan.mjs (resumen y --rule=<id>).
 * El formato es estable porque las skills lo usan como contrato con los agentes.
 */
import type { Severity } from '@rnr/shared';

export interface SummaryRow {
  categoryName: string;
  heuristic: boolean;
  hits: number;
  impact: Severity;
  ruleId: string;
}

export interface RuleHitRow {
  file: string;
  line: number;
  note: string;
  text: string;
}

const IMPACTS = new Set(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);

export function parseSummary(output: string): SummaryRow[] {
  const rows: SummaryRow[] = [];
  for (const line of output.split(/\r?\n/)) {
    const impact = line.slice(0, 9).trim();
    if (!IMPACTS.has(impact)) continue;
    // Columnas con padEnd: IMPACT(9) HITS(5) CATEGORY(24) RULE(40) FIRST HIT
    const hits = Number.parseInt(line.slice(9, 14), 10);
    const categoryName = line.slice(14, 38).trim();
    const ruleId = line.slice(38).trim().split(/\s+/)[0] ?? '';
    if (!Number.isFinite(hits) || !ruleId) continue;
    rows.push({ categoryName, heuristic: /\(heuristic\)\s*$/.test(line), hits, impact: impact as Severity, ruleId });
  }
  return rows;
}

const HIT_RE = /^(.+?):(\d+) {2}(?:\[(.+?)\] )?(.*)$/;

export function parseRuleHits(output: string): RuleHitRow[] {
  const out: RuleHitRow[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line || line.startsWith('rule ') || line.startsWith('…')) continue;
    const m = line.match(HIT_RE);
    if (!m) continue;
    out.push({ file: m[1]!, line: Number(m[2]), note: m[3] ?? '', text: m[4] ?? '' });
  }
  return out;
}

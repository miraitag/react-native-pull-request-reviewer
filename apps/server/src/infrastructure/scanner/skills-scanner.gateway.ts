/**
 * Ejecuta los scan.mjs de las skills (cero dependencias, cero tokens) y
 * convierte su salida en candidatos. Las reglas con hits se consultan en
 * paralelo con --rule=<id> para obtener archivo, línea y nota de cada uno.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { SkillId } from '@rnr/shared';
import type { ScanHitDomainModel } from '../../domain/model/finding.domain-model.ts';
import type { ScanRequest, ScannerGateway } from '../../domain/gateway/ports.ts';
import { parseRuleHits, parseSummary, type SummaryRow } from './scan-output.parser.ts';

const run = promisify(execFile);

export const SKILL_FOLDERS: Record<SkillId, string> = {
  architecture: 'react-native-scotia-movil-mx-architecture-skills',
  'code-quality': 'react-native-scotia-movil-mx-code-quality-skills',
};

export function scannerPath(skillsDir: string, skill: SkillId): string {
  return join(skillsDir, 'skills', SKILL_FOLDERS[skill], 'scripts', 'scan.mjs');
}

export class SkillsScannerGateway implements ScannerGateway {
  constructor(private readonly skillsDir: string) {}

  async scan(req: ScanRequest): Promise<ScanHitDomainModel[]> {
    const script = scannerPath(this.skillsDir, req.skill);
    if (!existsSync(script)) throw new Error(`No se encontró ${script}. Revisa SKILLS_DIR.`);
    const scope = req.base ? ['--scope=diff', `--base=${req.base}`] : ['--scope=full'];
    const summary = parseSummary(await this.exec(script, req.root, scope));
    const perRule = await mapLimit(summary, 4, async (row) =>
      parseRuleHits(await this.exec(script, req.root, [...scope, `--rule=${row.ruleId}`, '--limit=500'])).map((h) => toHit(req.skill, row, h)),
    );
    return perRule.flat();
  }

  private async exec(script: string, cwd: string, args: string[]): Promise<string> {
    const { stdout } = await run(process.execPath, [script, ...args], { cwd, maxBuffer: 8 * 1024 * 1024, timeout: 180_000 }).catch((e: Error & { stderr?: string }) => {
      throw new Error(`scan.mjs falló: ${(e.stderr ?? e.message).slice(0, 400)}`);
    });
    return stdout;
  }
}

/** Respaldo del modo mock cuando no hay skills instaladas: salidas grabadas. */
export class FixtureScannerGateway implements ScannerGateway {
  constructor(private readonly outputDir: string) {}

  async scan(req: ScanRequest): Promise<ScanHitDomainModel[]> {
    const summary = parseSummary(await readFile(join(this.outputDir, `${req.skill}.summary.txt`), 'utf8'));
    const rows = await Promise.all(summary.map(async (row) => {
      const p = join(this.outputDir, `${req.skill}.${row.ruleId}.txt`);
      const text = existsSync(p) ? await readFile(p, 'utf8') : '';
      return parseRuleHits(text).map((h) => toHit(req.skill, row, h));
    }));
    return rows.flat();
  }
}

function toHit(skill: SkillId, row: SummaryRow, h: { file: string; line: number; note: string; text: string }): ScanHitDomainModel {
  return { categoryName: row.categoryName, file: h.file, heuristic: row.heuristic, impact: row.impact, line: h.line, note: h.note, ruleId: row.ruleId, skill, text: h.text };
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  });
  await Promise.all(workers);
  return out;
}

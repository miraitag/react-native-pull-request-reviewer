/**
 * Lee rules/*.md de ambas skills una sola vez y guarda en memoria un extracto
 * compacto por regla. A la IA sólo se le manda el extracto de las reglas que
 * tuvieron hits (token rule #2 de las skills).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Severity, SkillId } from '@rnr/shared';
import type { RuleDomainModel, SkillInfoDomainModel } from '../../domain/model/rule.domain-model.ts';
import type { RuleCatalogGateway } from '../../domain/gateway/ports.ts';
import { SKILL_FOLDERS, scannerPath } from '../scanner/skills-scanner.gateway.ts';

const EXCERPT_MAX = 1800;
const EXAMPLE_MAX_LINES = 14;

export class MarkdownRuleCatalog implements RuleCatalogGateway {
  private readonly rules = new Map<string, RuleDomainModel>();
  private readonly info: SkillInfoDomainModel[] = [];

  constructor(private readonly skillsDir: string) {
    for (const skill of Object.keys(SKILL_FOLDERS) as SkillId[]) this.load(skill);
  }

  getRule(skill: SkillId, ruleId: string): RuleDomainModel | null {
    return this.rules.get(`${skill}/${ruleId}`) ?? null;
  }

  skills(): SkillInfoDomainModel[] {
    return this.info;
  }

  private load(skill: SkillId): void {
    const dir = join(this.skillsDir, 'skills', SKILL_FOLDERS[skill]);
    const rulesDir = join(dir, 'rules');
    const found = existsSync(rulesDir);
    let count = 0;
    if (found) {
      for (const file of readdirSync(rulesDir)) {
        if (!file.endsWith('.md') || file.startsWith('_')) continue;
        const rule = parseRule(skill, file.replace(/\.md$/, ''), readFileSync(join(rulesDir, file), 'utf8'));
        this.rules.set(`${skill}/${rule.id}`, rule);
        count++;
      }
    }
    this.info.push({ found, path: dir, rules: count, scannerPath: scannerPath(this.skillsDir, skill), skill, version: readVersion(dir) });
  }
}

function readVersion(dir: string): string | null {
  try {
    const meta = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8')) as { version?: string };
    if (meta.version) return meta.version;
  } catch { /* sin metadata.json */ }
  try {
    return readFileSync(join(dir, 'SKILL.md'), 'utf8').match(/version:\s*'?([\d.]+)'?/)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function parseRule(skill: SkillId, id: string, md: string): RuleDomainModel {
  const fm = md.match(/^---\n([\s\S]*?)\n---/);
  const front = fm?.[1] ?? '';
  const field = (k: string) => front.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const body = fm ? md.slice(fm[0].length) : md;
  const title = field('title') ?? body.match(/^##\s+(.+)$/m)?.[1] ?? id;
  const impact = (field('impact')?.toUpperCase() ?? 'MEDIUM') as Severity;

  const blocks = [...body.matchAll(/\*\*(Incorrect|Correct)[^*]*\*\*:?\s*\n+```\w*\n([\s\S]*?)```/g)];
  const correct = blocks.find((b) => b[1] === 'Correct')?.[2] ?? null;
  const incorrect = blocks.find((b) => b[1] === 'Incorrect')?.[2] ?? null;
  const summary = firstParagraph(body);

  const parts = [`# ${title} (${impact})`, summary];
  if (incorrect) parts.push(`Incorrect:\n\`\`\`\n${clip(incorrect, 20)}\n\`\`\``);
  if (correct) parts.push(`Correct:\n\`\`\`\n${clip(correct, 24)}\n\`\`\``);
  const excerpt = parts.join('\n\n').slice(0, EXCERPT_MAX);

  return { correctExample: correct ? clip(correct, EXAMPLE_MAX_LINES) : null, excerpt, id, impact, skill, summary, title };
}

function firstParagraph(body: string): string {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => /^\*\*Impact/.test(l));
  const rest = lines.slice(start >= 0 ? start + 1 : 0);
  const paras: string[] = [];
  let cur: string[] = [];
  for (const l of rest) {
    if (/^\*\*(Incorrect|Correct)/.test(l) || l.startsWith('```')) break;
    if (!l.trim()) { if (cur.length) { paras.push(cur.join(' ')); cur = []; } continue; }
    if (l.startsWith('#')) continue;
    cur.push(l.replace(/^>\s?/, '').trim());
  }
  if (cur.length) paras.push(cur.join(' '));
  // El primer bloque suele ser "> **Scope:** …"; preferimos la explicación.
  const pick = paras.find((p) => !/^\*\*Scope/.test(p)) ?? paras[0] ?? '';
  return pick.slice(0, 600);
}

function clip(code: string, maxLines: number): string {
  const lines = code.replace(/\s+$/, '').split('\n');
  return lines.length > maxLines ? [...lines.slice(0, maxLines), '// …'].join('\n') : lines.join('\n');
}

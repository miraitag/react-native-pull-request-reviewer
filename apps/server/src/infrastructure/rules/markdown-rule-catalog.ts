/**
 * Descubre las skills en <SKILLS_DIR>/skills/* (las que traen scripts/scan.mjs),
 * lee sus categorías de rules/_sections.md y sus rules/*.md una sola vez. A la
 * IA sólo se le manda el extracto de las reglas que tuvieron hits.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CategoryDescriptor, Severity, SkillId } from "@rnr/shared";
import type {
  RuleDomainModel,
  SkillInfoDomainModel,
} from "../../domain/model/rule.domain-model.ts";
import type { RuleCatalogGateway } from "../../domain/gateway/ports.ts";
import {
  NoteTranslator,
  readTranslations,
  sourceHash,
  type TranslationsFile,
} from "./rule-translations.ts";

const EXCERPT_MAX = 1800;
const EXAMPLE_MAX_LINES = 14;

/** Carpetas de skill con escáner, en orden alfabético (define el orden de navegación). */
export function discoverSkillDirs(skillsDir: string): string[] {
  const root = join(skillsDir, "skills");
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, "scripts", "scan.mjs")))
    .map((d) => join(root, d.name))
    .sort();
}

/** Id con el que scan.mjs etiqueta sus resultados: `run({ skill: "architecture", … })`. */
export function readSkillId(dir: string): SkillId {
  const src = readFileSync(join(dir, "scripts", "scan.mjs"), "utf8");
  return (
    src.match(/\brun\(\{\s*skill:\s*["']([\w-]+)["']/)?.[1] ??
    dir.split(/[\\/]/).pop()!
  );
}

/** `## 3. Domain (domain)` · `## 1. Names — Cross-cutting (naming)` → categoría. */
export function parseSections(
  md: string,
  label: (id: string) => string | undefined,
): CategoryDescriptor[] {
  const out: CategoryDescriptor[] = [];
  for (const m of md.matchAll(/^##\s+(\d+)\.\s+(.+?)\s*\(([\w-]+)\)\s*$/gm)) {
    const scannerName = m[2]!.split(/\s+—\s+/)[0]!.trim();
    out.push({
      id: m[3]!,
      label: label(m[3]!) ?? scannerName,
      order: Number(m[1]),
      scannerName,
    });
  }
  return out.sort((a, b) => a.order - b.order);
}

export class MarkdownRuleCatalog implements RuleCatalogGateway {
  private readonly rules = new Map<string, RuleDomainModel>();
  private readonly info: SkillInfoDomainModel[] = [];
  private readonly notes: NoteTranslator;

  /** `fallbackSkills`: ids a listar (sin reglas) si SKILLS_DIR no tiene skills, p. ej. en mock. */
  constructor(
    skillsDir: string,
    private readonly translations: TranslationsFile = readTranslations(),
    fallbackSkills: SkillId[] = [],
  ) {
    this.notes = new NoteTranslator(translations.notes);
    for (const dir of discoverSkillDirs(skillsDir)) this.load(dir);
    if (!this.info.length)
      for (const skill of fallbackSkills)
        this.info.push({
          ...this.describe(skill, []),
          found: false,
          path: join(skillsDir, "skills"),
          rules: 0,
          scannerPath: "",
          translationsMissing: [],
          translationsStale: [],
          version: null,
        });
  }

  getRule(skill: SkillId, ruleId: string): RuleDomainModel | null {
    return this.rules.get(`${skill}/${ruleId}`) ?? null;
  }

  categoryFor(skill: SkillId, scannerName: string): CategoryDescriptor {
    const name = scannerName.trim();
    const known = this.info
      .find((s) => s.skill === skill)
      ?.categories.find((c) => c.scannerName.toLowerCase() === name.toLowerCase());
    if (known) return known;
    // Categoría que el escáner imprime pero _sections.md no declara: se muestra igual, al final.
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other";
    return { id, label: name || id, order: 900, scannerName: name };
  }

  translateNote(note: string): string {
    return this.notes.translate(note) ?? note;
  }

  skills(): SkillInfoDomainModel[] {
    return this.info;
  }

  private describe(skill: SkillId, categories: CategoryDescriptor[]) {
    const es = this.translations.skills[skill];
    return { categories, label: es?.label ?? skill, skill, subtitle: es?.subtitle ?? null };
  }

  private load(dir: string): void {
    const skill = readSkillId(dir);
    if (this.info.some((s) => s.skill === skill)) {
      console.warn(`[skills] ${dir} repite el id "${skill}": se ignora`);
      return;
    }
    const rulesDir = join(dir, "rules");
    const sectionsPath = join(rulesDir, "_sections.md");
    const categories = existsSync(sectionsPath)
      ? parseSections(
          readFileSync(sectionsPath, "utf8"),
          (id) => this.translations.categories[`${skill}/${id}`],
        )
      : [];
    const found = existsSync(rulesDir);
    let count = 0;
    const translationsMissing: string[] = [];
    const translationsStale: string[] = [];
    if (found) {
      for (const file of readdirSync(rulesDir)) {
        if (!file.endsWith(".md") || file.startsWith("_")) continue;
        const rule = parseRule(
          skill,
          file.replace(/\.md$/, ""),
          readFileSync(join(rulesDir, file), "utf8"),
        );
        // El extracto para la IA se queda en inglés (fiel a la skill); título y resumen se muestran en español.
        const es = this.translations.rules[`${skill}/${rule.id}`];
        if (!es) translationsMissing.push(rule.id);
        else if (es.sourceHash !== sourceHash(rule.title, rule.summary))
          // La regla cambió: se muestra el texto vigente en inglés, nunca una traducción obsoleta.
          translationsStale.push(rule.id);
        else {
          rule.title = es.title;
          rule.summary = es.summary;
        }
        this.rules.set(`${skill}/${rule.id}`, rule);
        count++;
      }
    }
    this.info.push({
      ...this.describe(skill, categories),
      found,
      path: dir,
      rules: count,
      scannerPath: join(dir, "scripts", "scan.mjs"),
      translationsMissing,
      translationsStale,
      version: readVersion(dir),
    });
  }
}

function readVersion(dir: string): string | null {
  try {
    const meta = JSON.parse(
      readFileSync(join(dir, "metadata.json"), "utf8"),
    ) as { version?: string };
    if (meta.version) return meta.version;
  } catch {
    /* sin metadata.json */
  }
  try {
    return (
      readFileSync(join(dir, "SKILL.md"), "utf8").match(
        /version:\s*'?([\d.]+)'?/,
      )?.[1] ?? null
    );
  } catch {
    return null;
  }
}

export function parseRule(
  skill: SkillId,
  id: string,
  md: string,
): RuleDomainModel {
  const fm = md.match(/^---\n([\s\S]*?)\n---/);
  const front = fm?.[1] ?? "";
  const field = (k: string) =>
    front
      .match(new RegExp(`^${k}:\\s*(.+)$`, "m"))?.[1]
      ?.trim()
      .replace(/^['"]|['"]$/g, "");
  const body = fm ? md.slice(fm[0].length) : md;
  const title = field("title") ?? body.match(/^##\s+(.+)$/m)?.[1] ?? id;
  const impact = (field("impact")?.toUpperCase() ?? "MEDIUM") as Severity;

  const { correct, incorrect } = extractExamples(body);
  const summary = firstParagraph(body);

  const parts = [`# ${title} (${impact})`, summary];
  if (incorrect)
    parts.push(`Incorrect:\n\`\`\`\n${clip(incorrect, 20)}\n\`\`\``);
  if (correct) parts.push(`Correct:\n\`\`\`\n${clip(correct, 24)}\n\`\`\``);
  const excerpt = parts.join("\n\n").slice(0, EXCERPT_MAX);

  return {
    correctExample: correct ? clip(correct, EXAMPLE_MAX_LINES) : null,
    excerpt,
    id,
    impact,
    incorrectExample: incorrect ? clip(incorrect, EXAMPLE_MAX_LINES) : null,
    skill,
    summary,
    title,
  };
}

const MARKER = /^\s*(?:\/\/|#|\{\/\*|<!--)\s*(❌|✅)/u;
const TRAILING_MARKER = /(?:\/\/|#|\{\/\*|<!--)\s*(❌|✅)[^❌✅]*$/u;
const INLINE_FIX =
  /^(.*?\S)\s*(?:\/\/|#|\{\/\*)\s*❌\s*→\s*(.+?)\s*(?:\*\/\})?$/u;

/**
 * Ejemplos ❌/✅ de la regla. Soporta los formatos de las skills:
 * - bloques separados bajo **Incorrect** / **Correct**;
 * - un solo bloque bajo **Incorrect / Correct** con comentarios `// ❌ …` / `// ✅ …`
 *   al inicio de un tramo o al final de cada línea;
 * - líneas `código // ❌ → corrección` (incorrecto y correcto en la misma línea);
 * - líneas `incorrecto → correcto` (nombres de archivo, rutas), también con `→` al
 *   inicio de la línea siguiente.
 */
export function extractExamples(body: string): {
  correct: string | null;
  incorrect: string | null;
} {
  const bad: string[] = [];
  const good: string[] = [];
  let structure: string | null = null;
  for (const m of body.matchAll(
    /(?:^\*\*([^*\n]+)\*\*:?\s*\n+)?^```(\w*)\n([\s\S]*?)^```/gm,
  )) {
    const heading = (m[1] ?? "").toLowerCase();
    const code = m[3]!.replace(/\s+$/, "");
    const isBad =
      heading.startsWith("incorrect") && !heading.includes("correct", 9);
    const isGood = heading.startsWith("correct");
    if (isBad) {
      bad.push(code);
      continue;
    }
    if (isGood) {
      good.push(code);
      continue;
    }
    const lines = code.split("\n");
    const cur = { bad: [] as string[], good: [] as string[] };
    if (lines.some((l) => MARKER.test(l) || TRAILING_MARKER.test(l))) {
      let mode: "bad" | "good" | null = null;
      for (const line of lines) {
        const swap = line.match(INLINE_FIX);
        if (swap) {
          cur.bad.push(swap[1]!);
          cur.good.push(swap[2]!);
          mode = null;
          continue;
        }
        const mk = line.match(MARKER) ?? line.match(TRAILING_MARKER);
        if (mk) mode = mk[1] === "❌" ? "bad" : "good";
        if (mode) cur[mode].push(line);
      }
    } else if (
      heading.includes("incorrect") &&
      lines.some((l) => l.includes("→"))
    ) {
      lines.forEach((line, i) => {
        if (!line.includes("→")) return;
        const [left, right] = line.split(/\s*→\s*/);
        // `→` al inicio de la línea: el incorrecto es la línea anterior.
        cur.bad.push(
          left!.trim() ? left!.trimEnd() : (lines[i - 1] ?? "").trimEnd(),
        );
        cur.good.push(right!.trim());
      });
    } else {
      // Bloque sin marcas (p. ej. la estructura de carpetas esperada): respaldo si no hay ✅.
      if (!structure && !/^(bash|sh|shell|zsh)$/.test(m[2] ?? ""))
        structure = code;
      continue;
    }
    if (cur.bad.length) bad.push(trimBlank(cur.bad));
    if (cur.good.length) good.push(trimBlank(cur.good));
  }
  if (!good.length && structure) good.push(structure);
  return {
    correct: good.length ? good.join("\n\n") : null,
    incorrect: bad.length ? bad.join("\n\n") : null,
  };
}

function trimBlank(lines: string[]): string {
  return lines.join("\n").replace(/^\s*\n|\s+$/g, "");
}

function firstParagraph(body: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => /^\*\*Impact/.test(l));
  const rest = lines.slice(start >= 0 ? start + 1 : 0);
  const paras: string[] = [];
  let cur: string[] = [];
  for (const l of rest) {
    if (/^\*\*(Incorrect|Correct)/.test(l) || l.startsWith("```")) break;
    if (!l.trim()) {
      if (cur.length) {
        paras.push(cur.join(" "));
        cur = [];
      }
      continue;
    }
    if (l.startsWith("#")) continue;
    cur.push(l.replace(/^>\s?/, "").trim());
  }
  if (cur.length) paras.push(cur.join(" "));
  // El primer bloque suele ser "> **Scope:** …"; preferimos la explicación.
  const pick = paras.find((p) => !/^\*\*Scope/.test(p)) ?? paras[0] ?? "";
  return pick.slice(0, 600);
}

function clip(code: string, maxLines: number): string {
  const lines = code.replace(/\s+$/, "").split("\n");
  return lines.length > maxLines
    ? [...lines.slice(0, maxLines), "// …"].join("\n")
    : lines.join("\n");
}

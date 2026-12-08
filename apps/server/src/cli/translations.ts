/**
 * Mantenimiento del catálogo de traducciones (rule-translations.es.json).
 *
 *   pnpm translations check           lista reglas/notas sin traducir o desactualizadas
 *   pnpm translations prompt          escribe un prompt para Copilot con lo pendiente
 *   pnpm translations apply <json>    fusiona la respuesta de Copilot en el catálogo
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { extractJson } from "@rnr/shared";
import { z } from "zod";
import { loadEnv } from "../config/env.ts";
import {
  discoverSkillDirs,
  parseRule,
  readSkillId,
} from "../infrastructure/rules/markdown-rule-catalog.ts";
import {
  NoteTranslator,
  TRANSLATIONS_PATH,
  readTranslations,
  sourceHash,
  writeTranslations,
} from "../infrastructure/rules/rule-translations.ts";

interface SourceRule {
  summary: string;
  title: string;
}

const env = loadEnv();
const translations = readTranslations();

function sourceRules(): Map<string, SourceRule> {
  const out = new Map<string, SourceRule>();
  const skillDirs = discoverSkillDirs(env.skillsDir);
  if (!skillDirs.length)
    throw new Error(
      `No se encontraron skills en ${join(env.skillsDir, "skills")}. Revisa SKILLS_DIR.`,
    );
  for (const skillDir of skillDirs) {
    const skill = readSkillId(skillDir);
    const dir = join(skillDir, "rules");
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md") || file.startsWith("_")) continue;
      const rule = parseRule(
        skill,
        file.replace(/\.md$/, ""),
        readFileSync(join(dir, file), "utf8"),
      );
      out.set(`${skill}/${rule.id}`, {
        summary: rule.summary,
        title: rule.title,
      });
    }
  }
  return out;
}

/**
 * Notas que emite scan.mjs: literales tras note:, note =, && "…", return "…"
 * y el último argumento de cualquier llamada (push(…, "…"), fileHit(…, "…")),
 * también cuando el formateador lo parte en varias líneas.
 */
function sourceNotes(): string[] {
  const notes = new Set<string>();
  for (const skillDir of discoverSkillDirs(env.skillsDir)) {
    const path = join(skillDir, "scripts", "scan.mjs");
    const src = readFileSync(path, "utf8");
    const categories = new Set(
      [...src.matchAll(/\bcat:\s*"([^"]+)"/g)].map((m) => m[1]!),
    );
    const lit = /("([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`)/.source;
    const prefixed = new RegExp(
      `(?:\\bnote\\s*[:=]|&&|\\breturn)\\s*${lit}`,
      "g",
    );
    const lastArg = new RegExp(`,\\s*${lit}\\s*,?\\s*\\)`, "g");
    for (const m of [...src.matchAll(prefixed), ...src.matchAll(lastArg)]) {
      const note = (m[2] ?? m[3] ?? m[4] ?? "").replace(/\$\{[^}]+\}/g, "{}");
      if (
        note.includes(" ") &&
        !categories.has(note) &&
        note !== note.toUpperCase()
      )
        notes.add(note);
    }
  }
  return [...notes].sort();
}

function pending() {
  const rules = sourceRules();
  const missing: string[] = [];
  const stale: string[] = [];
  for (const [key, r] of rules) {
    const es = translations.rules[key];
    if (!es) missing.push(key);
    else if (es.sourceHash !== sourceHash(r.title, r.summary)) stale.push(key);
  }
  const translator = new NoteTranslator(translations.notes);
  const notes = sourceNotes().filter((n) => translator.translate(n) === null);
  return { missing, notes, rules, stale };
}

function check(): void {
  const { missing, notes, stale } = pending();
  console.log(`Catálogo: ${TRANSLATIONS_PATH}`);
  console.log(
    `Reglas sin traducir (${missing.length}): ${missing.join(", ") || "—"}`,
  );
  console.log(
    `Reglas desactualizadas (${stale.length}): ${stale.join(", ") || "—"}`,
  );
  console.log(
    `Notas sin traducir (${notes.length}):${notes.length ? `\n  ${notes.join("\n  ")}` : " —"}`,
  );
  if (missing.length || stale.length || notes.length) process.exitCode = 1;
}

function prompt(): void {
  const { missing, notes, rules, stale } = pending();
  const keys = [...missing, ...stale];
  if (!keys.length && !notes.length) {
    console.log("No hay traducciones pendientes.");
    return;
  }
  const input = {
    notes,
    rules: Object.fromEntries(keys.map((k) => [k, rules.get(k)!])),
  };
  const text = [
    "Traduce al español de México estos textos de reglas de revisión de código React Native.",
    "Conserva sin traducir lo que esté entre backticks, los identificadores de código, rutas y nombres de archivo, y el Markdown (**negritas**).",
    "Tono técnico y directo, dirigido a desarrolladores. Títulos cortos.",
    "En las notas, `{}` es una parte variable: consérvala tal cual en la traducción.",
    "Responde SOLO con JSON válido con la forma:",
    '{"rules":{"<clave>":{"title":"…","summary":"…"}},"notes":{"<nota en inglés>":"<nota en español>"}}',
    "",
    "```json",
    JSON.stringify(input, null, 2),
    "```",
  ].join("\n");
  mkdirSync(env.handoffDir, { recursive: true });
  const out = join(env.handoffDir, "translations.prompt.md");
  writeFileSync(out, text);
  console.log(
    `${keys.length} reglas y ${notes.length} notas pendientes.\nPrompt: ${out}\nPégalo en Copilot Chat, guarda la respuesta JSON en un archivo y ejecuta: pnpm translations apply <archivo>`,
  );
}

const responseSchema = z.object({
  notes: z.record(z.string()).default({}),
  rules: z
    .record(z.object({ summary: z.string(), title: z.string() }))
    .default({}),
});

function apply(file: string | undefined): void {
  if (!file) throw new Error("Uso: pnpm translations apply <archivo.json>");
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const response = responseSchema.parse(
    extractJson(readFileSync(path, "utf8")),
  );
  const rules = sourceRules();
  let applied = 0;
  for (const [key, es] of Object.entries(response.rules)) {
    const src = rules.get(key);
    if (!src) {
      console.warn(`Se ignora ${key}: la regla no existe en las skills.`);
      continue;
    }
    translations.rules[key] = {
      sourceHash: sourceHash(src.title, src.summary),
      summary: es.summary.trim(),
      title: es.title.trim(),
    };
    applied++;
  }
  Object.assign(translations.notes, response.notes);
  writeTranslations(translations);
  console.log(
    `Aplicadas ${applied} reglas y ${Object.keys(response.notes).length} notas en ${TRANSLATIONS_PATH}. Reinicia el servidor.`,
  );
}

const [command, arg] = process.argv.slice(2);
if (command === "check") check();
else if (command === "prompt") prompt();
else if (command === "apply") apply(arg);
else {
  console.error("Uso: pnpm translations <check|prompt|apply <archivo.json>>");
  process.exitCode = 1;
}

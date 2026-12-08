/**
 * Catálogo de traducciones al español de las reglas de las skills y de las
 * notas de scan.mjs. Las skills siguen siendo la fuente del análisis; esto
 * sólo traduce lo que se muestra y se publica. Cada regla guarda el hash del
 * texto en inglés del que salió, para detectar traducciones desactualizadas.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const TRANSLATIONS_PATH = fileURLToPath(
  new URL("./rule-translations.es.json", import.meta.url),
);

export interface RuleTranslation {
  sourceHash: string;
  summary: string;
  title: string;
}

export interface TranslationsFile {
  /** Clave `<skill>/<id de sección>` → etiqueta en español de la categoría. */
  categories: Record<string, string>;
  /** Nota en inglés → español. `{}` marca una parte variable que se conserva. */
  notes: Record<string, string>;
  /** Clave `<skill>/<ruleId>`. */
  rules: Record<string, RuleTranslation>;
  /** Id de skill → etiqueta en español y subtítulo del Resumen. */
  skills: Record<string, { label: string; subtitle?: string }>;
}

export const sourceHash = (title: string, summary: string) =>
  createHash("sha1").update(`${title}\n${summary}`).digest("hex").slice(0, 12);

export function readTranslations(path = TRANSLATIONS_PATH): TranslationsFile {
  if (!existsSync(path))
    return { categories: {}, notes: {}, rules: {}, skills: {} };
  const raw = JSON.parse(
    readFileSync(path, "utf8"),
  ) as Partial<TranslationsFile>;
  return {
    categories: raw.categories ?? {},
    notes: raw.notes ?? {},
    rules: raw.rules ?? {},
    skills: raw.skills ?? {},
  };
}

export function writeTranslations(
  file: TranslationsFile,
  path = TRANSLATIONS_PATH,
): void {
  const sorted = <T>(o: Record<string, T>) =>
    Object.fromEntries(
      Object.entries(o).sort(([a], [b]) => a.localeCompare(b)),
    );
  writeFileSync(
    path,
    `${JSON.stringify({ categories: sorted(file.categories), notes: sorted(file.notes), rules: sorted(file.rules), skills: sorted(file.skills) }, null, 2)}\n`,
  );
}

export class NoteTranslator {
  private readonly exact = new Map<string, string>();
  private readonly patterns: { re: RegExp; to: string }[] = [];

  constructor(notes: Record<string, string>) {
    for (const [from, to] of Object.entries(notes)) {
      if (!from.includes("{}")) {
        this.exact.set(from, to);
        continue;
      }
      const source = from
        .split("{}")
        .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("(.+?)");
      this.patterns.push({ re: new RegExp(`^${source}$`), to });
    }
  }

  /** Devuelve la nota en español o null si no hay traducción. */
  translate(note: string): string | null {
    const hit = this.exact.get(note);
    if (hit !== undefined) return hit;
    for (const { re, to } of this.patterns) {
      const m = note.match(re);
      if (m) {
        let i = 1;
        return to.replace(/\{\}/g, () => m[i++] ?? "");
      }
    }
    return null;
  }
}

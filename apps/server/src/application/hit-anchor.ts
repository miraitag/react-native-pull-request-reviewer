/**
 * El escáner reporta líneas aproximadas: la línea 1 en chequeos de archivo,
 * el inicio de un bloque (`useEffect(`, `.post<…>(`, `async () =>`) o un
 * índice de regex desplazado una línea. Este paso, común a todas las reglas,
 * mueve cada hallazgo a la línea exacta del problema, prefiriendo las líneas
 * añadidas por el cambio.
 */
import type { ScanHitDomainModel } from "../domain/model/finding.domain-model.ts";

interface Focus {
  /** Línea objetivo dentro del alcance; "end" = cierre del bloque. */
  find: RegExp | "end";
  /** Busca en todo el archivo (sólo para hallazgos de archivo, línea 1). */
  file?: true;
  ruleId: string;
  /** Distingue entre varios chequeos de la misma regla (por nota o texto). */
  when?: RegExp;
}

const FOCUS: Focus[] = [
  // Chequeos de archivo completo (el escáner reporta la línea 1).
  {
    file: true,
    find: /\bmargin(Top|Bottom|Left|Right|Vertical|Horizontal)\s*:/,
    ruleId: "styles-gap-spacing",
  },
  {
    file: true,
    find: /\buseContext\(/,
    ruleId: "state-context-api",
    when: /without guard/,
  },
  {
    file: true,
    find: /<ScrollView\b/,
    ruleId: "lists-sectionlist",
    when: /nested map/,
  },
  { file: true, find: /\buseState\(/, ruleId: "api-context-reducer" },
  {
    file: true,
    find: /\b(check|request)\(\s*\w*PERMISSIONS/,
    ruleId: "api-native-permissions",
    when: /BLOCKED/,
  },
  {
    file: true,
    find: /\buseForm\b/,
    ruleId: "api-rhf-yup-resolver",
    when: /no resolver/,
  },
  {
    file: true,
    find: /\bhandleSubmit\(|\bonPress=|\buseForm\b/,
    ruleId: "api-form-submit-viewmodel",
  },
  {
    file: true,
    find: /defaultValues/,
    ruleId: "api-dynamic-schema-builder",
    when: /reset\(\)/,
  },
  {
    file: true,
    find: /createContext</,
    ruleId: "conv-theme-provider",
    when: /raw colors/,
  },
  {
    file: true,
    find: /\bawait\b|\w+Gateway\w*\.\w+\(|useEffect\(/,
    ruleId: "navigation-conventions",
    when: /business logic/,
  },
  // Bloques: el escáner marca el inicio; el problema está dentro.
  {
    find: /^\s*(\{|\[|\.\.\.)/,
    ruleId: "data-gateway-impl-conventions",
    when: /object literal|spread/,
  },
  {
    find: "end",
    ruleId: "state-useeffect-cleanup",
    when: /no dependency array/,
  },
  {
    find: /setInterval\(|setTimeout\(|addEventListener\(|addListener\(|\.subscribe\(|\.on\(\s*['"]|\bfetch\(|Animated\.\w+\(|requestAnimationFrame\(/,
    ruleId: "state-useeffect-cleanup",
    when: /without cleanup/,
  },
  {
    find: /\bset[A-Z]\w*\(/,
    ruleId: "state-useeffect-cleanup",
    when: /setState after/,
  },
  { find: /\bset[A-Z]\w*\(/, ruleId: "state-derived-state" },
  {
    file: true,
    find: /\bawait\s+[\w.]*[gG]ateway\w*\.\w+\(/,
    ruleId: "api-async-error-handling",
    when: /not branched/,
  },
];

const MAX_BLOCK_LINES = 200;
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

export function anchorHit(
  hit: ScanHitDomainModel,
  lines: string[],
  added: ReadonlySet<number>,
): ScanHitDomainModel {
  if (!lines.length) return hit;
  const start = alignToText(hit, lines);
  const focus = FOCUS.find(
    (f) =>
      f.ruleId === hit.ruleId &&
      (!f.file || start === 1) &&
      (!f.when || f.when.test(`${hit.note} ${hit.text}`)),
  );
  const [from, to] = focus?.file
    ? [0, lines.length - 1]
    : [start - 1, blockEnd(lines, start - 1)];
  const find = focus?.find ?? keyAfterArrow(hit.text);
  const line =
    find === "end"
      ? to + 1
      : find
        ? pick(lines, from, to, find, start, added)
        : start;
  if (line === hit.line) return hit;
  return {
    ...hit,
    line,
    // En los chequeos de archivo el texto era el mensaje: pasa a ser la nota.
    note: hit.note || (focus?.file ? hit.text : ""),
    text: lines[line - 1]!.trim(),
  };
}

/** Corrige índices desplazados: busca el texto reportado en las líneas vecinas. */
function alignToText(hit: ScanHitDomainModel, lines: string[]): number {
  const text = norm(hit.text);
  const at = (n: number) => norm(lines[n - 1] ?? "").includes(text);
  if (text.length < 6 || at(hit.line)) return hit.line;
  return [1, -1, 2, -2, 3, -3].map((d) => hit.line + d).find(at) ?? hit.line;
}

/** `prev → name` (reglas de orden alfabético): la línea donde aparece `name`. */
function keyAfterArrow(text: string): RegExp | null {
  const key = text.match(/(\w+)\s*→\s*(\w+)\s*$/)?.[2];
  return key ? new RegExp(`^\\s*(\\.\\.\\.)?${key}\\b`) : null;
}

/** Primera coincidencia añadida en el cambio; si no, la actual o la primera. */
function pick(
  lines: string[],
  from: number,
  to: number,
  re: RegExp,
  current: number,
  added: ReadonlySet<number>,
): number {
  const matches: number[] = [];
  for (let i = from; i <= to; i++) if (re.test(lines[i]!)) matches.push(i + 1);
  return (
    matches.find((n) => added.has(n)) ??
    (matches.includes(current) ? current : matches[0]) ??
    current
  );
}

/** Índice (0-based) de la línea que cierra el bloque abierto en `from`. */
function blockEnd(lines: string[], from: number): number {
  const last = Math.min(lines.length, from + MAX_BLOCK_LINES) - 1;
  let depth = 0;
  let opened = false;
  let quote: string | null = null;
  for (let r = from; r <= last; r++) {
    const s = lines[r]!;
    for (let c = 0; c < s.length; c++) {
      const ch = s[c]!;
      if (quote) {
        if (ch === "\\") c++;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === "/" && s[c + 1] === "/") break;
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if ("({[".includes(ch)) {
        depth++;
        opened = true;
      } else if (")}]".includes(ch)) depth--;
    }
    if (quote !== "`") quote = null;
    // Se evalúa al final de la línea: `async (e) => {` sigue abierto.
    if (!opened || depth <= 0) return r;
  }
  return last;
}

/**
 * Correcciones automáticas para reglas mecánicas: transforman la línea señalada
 * según el ✅ de la regla. Sólo proponen el cambio (quedan como sugerencia
 * revisable y editable); nunca modifican el repositorio. Si el patrón no
 * coincide exactamente, no se propone nada y se muestra el ejemplo de la regla.
 */
import { posix } from "node:path";
import type { RelatedChangeDto, SuggestionDto } from "@rnr/shared";
import { removeCatch, sortBlock } from "./block-autofix.ts";

type Fixer = (lines: string[], index: number) => string | null;

const balanced = (s: string) => {
  let depth = 0;
  for (const c of s) {
    if (c === "(") depth++;
    else if (c === ")" && --depth < 0) return false;
  }
  return depth === 0;
};

const replaceIfChanged = (
  line: string,
  re: RegExp,
  to: string | ((...m: string[]) => string),
) => {
  const out = line.replace(re, to as string);
  return out === line ? null : out;
};

const FIXERS: Record<string, Fixer> = {
  // <View style={[styles.a]} /> → <View style={styles.a} />
  "styles-single-style-no-array": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /(\b\w*[sS]tyle=)\{\[\s*([^[\],]+?)\s*,?\s*\]\}/g,
      "$1{$2}",
    ),

  // as ViewStyle → satisfies ViewStyle
  "styles-type-assertions": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /\bas\s+(ViewStyle|TextStyle|ImageStyle)\b/g,
      "satisfies $1",
    ),

  // const X: React.FC<Props> = ({ a }) => …  →  const X = ({ a }: Readonly<Props>) => …
  "ts-react-fc": (lines, i) => {
    const line = lines[i]!;
    const typed = line.replace(
      /\b(const\s+\w+)\s*:\s*(?:React\.)?FC<\s*(\w+)\s*>\s*=\s*\(\s*([^():]*?)\s*\)\s*=>/,
      (_m, decl: string, props: string, params: string) =>
        `${decl} = (${params || "props"}: Readonly<${props}>) =>`,
    );
    if (typed !== line) return typed;
    return replaceIfChanged(
      line,
      /\b(const\s+\w+)\s*:\s*(?:React\.)?FC\s*=/,
      "$1 =",
    );
  },

  // console.log(…) → if (__DEV__) console.log(…)
  "conv-dev-logging": (lines, i) => {
    const line = lines[i]!;
    const m = line.match(
      /^(\s*)(console\.(?:log|debug|info|warn|trace)\(.*\);?)\s*$/,
    );
    if (
      !m ||
      !balanced(m[2]!) ||
      /__DEV__/.test(`${lines[i - 1] ?? ""}${line}`)
    )
      return null;
    return `${m[1]}if (__DEV__) ${m[2]}`;
  },

  // {items.length && <X/>} → {items.length > 0 && <X/>} · {value && <X/>} → {Boolean(value) && <X/>}
  "components-conditional-rendering": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /\{\s*([\w$.?]+(?:\[[\w$'"]+\])?)\s*&&/g,
      (_m, operand: string) =>
        /\.length$/.test(operand)
          ? `{${operand} > 0 &&`
          : `{Boolean(${operand}) &&`,
    ),

  // .validate(values) → .validate(values, { abortEarly: false })
  "api-yup-schema": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /\.validate(Sync)?\(\s*([^,()]+?)\s*\)/g,
      ".validate$1($2, { abortEarly: false })",
    ),

  // TouchableOpacity / TouchableHighlight / TouchableWithoutFeedback → Pressable
  "components-functional-pressable": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /\bTouchable(?:Opacity|Highlight|WithoutFeedback)\b/g,
      "Pressable",
    ),

  // createStackNavigator / @react-navigation/stack → native-stack
  "nav-stack-navigator": (lines, i) =>
    replaceIfChanged(
      lines[i]!,
      /\bcreateStackNavigator\b|(['"])@react-navigation\/stack\1/g,
      (_m, quote?: string) =>
        quote
          ? `${quote}@react-navigation/native-stack${quote}`
          : "createNativeStackNavigator",
    ),

  // items.map((item, index) => <X key={index} />) → items.map((item) => <X key={item.id} />)
  "lists-stable-keys": (lines, i) => {
    const line = lines[i]!;
    const m = line.match(/\.map\(\s*\(\s*(\w+)\s*,\s*(index|idx|i)\s*\)\s*=>/);
    if (!m) return null;
    const [, item, idx] = m;
    if (
      new RegExp(`\\b${idx}\\b`).test(
        line
          .replace(m[0], "")
          .replace(new RegExp(`key=\\{\\s*${idx}\\s*\\}`, "g"), ""),
      )
    )
      return null;
    return replaceIfChanged(
      line.replace(m[0], `.map((${item}) =>`),
      new RegExp(`key=\\{\\s*${idx}\\s*\\}`, "g"),
      `key={${item}.id}`,
    );
  },
};

export interface RuleFix {
  /** Sólo las correcciones contextuales reescriben la explicación. */
  explanation?: string;
  related: RelatedChangeDto[];
  suggestion: SuggestionDto;
}

type ReadLines = (path: string) => Promise<string[]>;

/**
 * Parche derivado de la regla, o null si no aplica. Primero las correcciones
 * que leen otros archivos (mapper, data model) para usar nombres reales;
 * después las de una línea.
 */
export async function autofix(
  f: { file: string; line: number; note: string; ruleId: string },
  read: ReadLines,
): Promise<RuleFix | null> {
  if (
    f.ruleId === "data-gateway-impl-conventions" &&
    /as request|como petición/.test(f.note)
  ) {
    const fix = await gatewayRequestFix(f, read).catch(() => null);
    if (fix) return fix;
  }
  const lines = await read(f.file);
  const block = /alphab|alfab[eé]tic|A→Z/i.test(f.note)
    ? sortBlock(lines, f.line)
    : f.ruleId === "api-async-error-handling" && /catch/.test(f.note)
      ? removeCatch(lines, f.line)
      : null;
  if (block)
    return {
      related: [],
      suggestion: {
        endLine: block.endLine,
        original: lines.slice(block.startLine - 1, block.endLine),
        replacement: block.lines.join("\n"),
        startLine: block.startLine,
      },
    };
  const fixer = FIXERS[f.ruleId];
  if (!fixer) return null;
  const original = lines[f.line - 1];
  if (original === undefined) return null;
  const replacement = fixer(lines, f.line - 1);
  if (replacement === null || replacement === original) return null;
  return {
    related: [],
    suggestion: {
      endLine: f.line,
      original: [original],
      replacement,
      startLine: f.line,
    },
  };
}

const WRITE_CALL = /\.(post|put|patch)\s*(<[^>(]*>)?\s*\(/;
/** Declaración de método de clase (indentación de primer nivel). */
const METHOD_DECL =
  /^\s{0,4}(?:public\s+|private\s+|protected\s+)?(?:async\s+)?\w+\s*\(/;

/** `.post(url, { campaingId: request })` → `.post(url, XMapper.toDataModel(request))` + mapper + Request. */
async function gatewayRequestFix(
  f: { file: string; line: number },
  read: ReadLines,
): Promise<Required<RuleFix> | null> {
  const lines = await read(f.file);
  const callLine = lines
    .slice(0, f.line)
    .map((l, i) => ({ i, l }))
    .reverse()
    .slice(0, 6)
    .find(({ l }) => WRITE_CALL.test(l));
  if (!callLine) return null;
  const span = locateCallArg(lines, callLine.i + 1, WRITE_CALL, 1);
  if (!span || !span.text.startsWith("{")) return null;

  // Método que contiene la llamada: nombre y parámetros.
  const methodIdx = findMethod(lines, callLine.i, -1);
  if (methodIdx < 0) return null;
  const method = lines[methodIdx]!.match(/(\w+)\s*\(/)![1]!;
  const params = parseParams(signatureText(lines, methodIdx));
  const used = params.filter((p) =>
    new RegExp(`\\b${p.name}\\b`).test(span.text),
  );
  if (used.length !== 1) return null;
  const param = used[0]!;

  const nextMethod = findMethod(lines, callLine.i + 1, 1);
  const body = lines
    .slice(methodIdx, nextMethod < 0 ? undefined : nextMethod)
    .join("\n");
  const dataModel =
    lines[callLine.i]!.match(/<\s*(\w+DataModel)\./)?.[1] ??
    body.match(/\b(\w+DataModel)\.Response\b/)?.[1];
  const mapper =
    body.match(/\b(\w+Mapper)\.toDomainModel\b/)?.[1] ??
    (dataModel ? `${dataModel.replace(/DataModel$/, "")}Mapper` : null);
  if (!dataModel || !mapper) return null;

  const dir = posix.dirname(f.file);
  const mapperPath =
    importPath(lines, mapper, dir) ??
    posix.join(
      dir,
      "..",
      "mapper",
      `${kebab(mapper.replace(/Mapper$/, ""))}.mapper.ts`,
    );
  const dataModelPath = importPath(lines, dataModel, dir);
  const mapperLines = await read(mapperPath).catch(() => [] as string[]);
  const mapperHasToData = mapperLines.some((l) => /\btoDataModel\b/.test(l));

  // Parche en el gateway: sólo el argumento cambia, el resto de la línea se conserva.
  const first = lines[span.startLine - 1]!;
  const last = lines[span.endLine - 1]!;
  const replacement = `${first.slice(0, span.startCol)}${mapper}.toDataModel(${param.name})${last.slice(span.endCol)}`;
  const suggestion: SuggestionDto = {
    endLine: span.endLine,
    original: lines.slice(span.startLine - 1, span.endLine),
    replacement,
    startLine: span.startLine,
  };

  const related: RelatedChangeDto[] = [];
  const payload = `${dataModel}.Request.Payload`;
  if (!mapperHasToData) {
    const literal = reindent(span.text, "  ");
    const keys = mapperLines
      .join("\n")
      .match(new RegExp(`export const ${mapper}\\s*=\\s*\\{([^}]*)\\}`))?.[1];
    const exportKeys = [
      ...new Set([
        ...(keys ?? "toDomainModel")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean),
        "toDataModel",
      ]),
    ].sort();
    related.push({
      code: [
        `function toDataModel(`,
        `  ${param.name}: ${param.type}`,
        `): ${payload} {`,
        `  return ${literal};`,
        `}`,
        ``,
        `export const ${mapper} = {`,
        ...exportKeys.map((k) => `  ${k},`),
        `};`,
      ].join("\n"),
      file: mapperPath,
      note: mapperLines.length
        ? `agrega \`toDataModel\` y exponlo en \`${mapper}\``
        : `crea el mapper con \`toDataModel\``,
    });
  }
  const dmLines = dataModelPath
    ? await read(dataModelPath).catch(() => [] as string[])
    : [];
  if (dataModelPath && !dmLines.some((l) => /namespace\s+Request\b/.test(l))) {
    const fields = literalFields(span.text, param);
    if (fields)
      related.push({
        code: [
          `export namespace Request {`,
          `  export interface Payload {`,
          ...fields.map(([k, t]) => `    ${k}: ${t};`),
          `  }`,
          `}`,
        ].join("\n"),
        file: dataModelPath,
        note: `declara el Request dentro de \`export namespace ${dataModel}\``,
      });
  }

  const literalShort = span.text.replace(/\s+/g, " ");
  return {
    explanation:
      `En \`${method}\` el cuerpo de la petición se arma con el objeto literal \`${literalShort.length > 60 ? `${literalShort.slice(0, 57)}…` : literalShort}\` dentro del gateway. ` +
      `La regla pide que todo cuerpo de POST/PUT/PATCH salga de \`${mapper}.toDataModel\`, tipado como \`${payload}\`: ` +
      `reemplaza el literal por la llamada al mapper${related.length ? " y aplica los cambios en los archivos indicados" : ""}.`,
    related,
    suggestion,
  };
}

/** Declaración de método más cercana desde `from` (step -1 = hacia arriba). */
function findMethod(lines: string[], from: number, step: 1 | -1): number {
  for (let i = from; i >= 0 && i < lines.length; i += step)
    if (
      METHOD_DECL.test(lines[i]!) &&
      !/^\s*(if|for|while|switch|return)\b/.test(lines[i]!)
    )
      return i;
  return -1;
}

interface ArgSpan {
  /** Columna (0-based, exclusiva) donde termina el argumento en endLine. */
  endCol: number;
  endLine: number;
  startCol: number;
  startLine: number;
  text: string;
}

/** Argumento `argIndex` de la llamada `call` en la línea `lineNo` (1-based), aunque ocupe varias líneas. */
function locateCallArg(
  lines: string[],
  lineNo: number,
  call: RegExp,
  argIndex: number,
): ArgSpan | null {
  const m = call.exec(lines[lineNo - 1] ?? "");
  if (!m) return null;
  let depth = 0;
  let quote: string | null = null;
  let arg = 0;
  let start: { col: number; row: number } | null = null;
  const done = (row: number, col: number): ArgSpan | null => {
    if (!start) return null;
    // Recorta el blanco final para que endLine/endCol apunten al último carácter útil.
    while (row > start.row && !lines[row]!.slice(0, col).trim())
      col = lines[--row]!.length;
    col = lines[row]!.slice(0, col).trimEnd().length;
    const text = lines
      .slice(start.row, row + 1)
      .map((s, i, all) =>
        s.slice(
          i === 0 ? start!.col : 0,
          i === all.length - 1 ? col : undefined,
        ),
      )
      .join("\n");
    return {
      endCol: col,
      endLine: row + 1,
      startCol: start.col,
      startLine: start.row + 1,
      text,
    };
  };
  for (
    let row = lineNo - 1, col = m.index + m[0].length;
    row < lines.length;
    row++, col = 0
  ) {
    const s = lines[row]!;
    for (; col < s.length; col++) {
      const c = s[col]!;
      if (quote) {
        if (c === "\\") col++;
        else if (c === quote) quote = null;
        continue;
      }
      if (arg === argIndex && !start && !/\s/.test(c)) start = { col, row };
      if (c === '"' || c === "'" || c === "`") quote = c;
      else if ("({[".includes(c)) depth++;
      else if (")}]".includes(c)) {
        if (depth === 0) return arg === argIndex ? done(row, col) : null;
        depth--;
      } else if (c === "," && depth === 0) {
        if (arg === argIndex) return done(row, col);
        arg++;
      }
    }
  }
  return null;
}

/** Texto entre los paréntesis de la firma (puede ocupar varias líneas). */
function signatureText(lines: string[], start: number): string {
  const text = lines.slice(start, start + 12).join("\n");
  const open = text.indexOf("(");
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if ("(<{[".includes(text[i]!)) depth++;
    else if (")>}]".includes(text[i]!) && --depth === 0)
      return text.slice(open + 1, i);
  }
  return "";
}

function parseParams(sig: string): { name: string; type: string }[] {
  const out: { name: string; type: string }[] = [];
  let depth = 0;
  let cur = "";
  for (const c of `${sig},`) {
    if ("(<{[".includes(c)) depth++;
    else if (")>}]".includes(c)) depth--;
    if (c === "," && depth === 0) {
      const m = cur.trim().match(/^(\w+)\??\s*:\s*([\s\S]+)$/);
      if (m) out.push({ name: m[1]!, type: m[2]!.replace(/\s+/g, " ").trim() });
      cur = "";
    } else cur += c;
  }
  return out;
}

function importPath(
  lines: string[],
  symbol: string,
  dir: string,
): string | null {
  const src = lines.join("\n");
  const m = src.match(
    new RegExp(`import[^;]*\\b${symbol}\\b[^;]*from\\s*['"](\\.[^'"]+)['"]`),
  );
  if (!m) return null;
  const p = posix.normalize(posix.join(dir, m[1]!));
  return /\.tsx?$/.test(p) ? p : `${p}.ts`;
}

const kebab = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

function reindent(text: string, indent: string): string {
  const lines = text.split("\n");
  if (lines.length === 1) return text;
  const min = Math.min(
    ...lines
      .slice(1)
      .filter((l) => l.trim())
      .map((l) => l.match(/^\s*/)![0].length),
  );
  return [lines[0], ...lines.slice(1).map((l) => indent + l.slice(min))].join(
    "\n",
  );
}

/** Campos de un literal plano `{ a: x, b }` con el tipo deducido; null si es anidado. */
function literalFields(
  literal: string,
  param: { name: string; type: string },
): [string, string][] | null {
  const inner = literal.trim().replace(/^\{|\}$/g, "");
  if (/[{[(]|\.\.\./.test(inner)) return null;
  const fields: [string, string][] = [];
  for (const raw of inner
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [key, value = key] = raw.split(/\s*:\s*/) as [string, string?];
    if (!/^\w+$/.test(key)) return null;
    const v = value!.trim();
    const type =
      v === param.name
        ? param.type
        : v.startsWith(`${param.name}.`) && /^\w+$/.test(param.type)
          ? `${param.type}['${v.slice(param.name.length + 1)}']`
          : /^-?\d/.test(v)
            ? "number"
            : /^['"`]/.test(v)
              ? "string"
              : /^(true|false)$/.test(v)
                ? "boolean"
                : "unknown";
    fields.push([key, type]);
  }
  return fields.sort(([a], [b]) => a.localeCompare(b));
}

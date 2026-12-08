/**
 * Correcciones de varias líneas, genéricas por tipo de problema (no por regla):
 * ordenar miembros de un bloque A→Z y quitar try/catch / .catch() del
 * view-model. Trabajan sobre el formato de Prettier y devuelven null ante
 * cualquier estructura inesperada.
 */
export interface Patch {
  endLine: number;
  lines: string[];
  startLine: number;
}

const cmp = (a: string, b: string) =>
  a.localeCompare(b, "en", { sensitivity: "base" });
const indentOf = (l: string) => l.match(/^\s*/)![0].length;
/** Línea sin literales ni comentario final, para contar llaves. */
const code = (l: string) =>
  l.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, "");
const delta = (l: string) => {
  let d = 0;
  for (const c of code(l))
    d += "({[".includes(c) ? 1 : ")}]".includes(c) ? -1 : 0;
  return d;
};

/** Fila del `{`/`(`/`[` que abre el bloque que contiene `idx` y termina su línea. */
function enclosingOpen(lines: string[], idx: number): number | null {
  let depth = 0;
  for (let r = idx - 1; r >= Math.max(0, idx - 300); r--) {
    const s = code(lines[r]!);
    for (let c = s.length - 1; c >= 0; c--) {
      const ch = s[c]!;
      if (")}]".includes(ch)) depth++;
      else if ("({[".includes(ch) && depth-- === 0)
        return s.slice(c + 1).trim() ? null : r;
    }
  }
  return null;
}

const KEY = /^\s*(?:readonly\s+)?['"]?([\w$]+)/;
const SEP = /[,;]\s*$/;

/** Ordena A→Z los miembros (propiedades, llaves o desestructuración) del bloque de la línea `line`. */
export function sortBlock(lines: string[], line: number): Patch | null {
  const single = sortInline(lines[line - 1] ?? "");
  if (single) return { endLine: line, lines: [single], startLine: line };
  const open = enclosingOpen(lines, line - 1);
  if (open === null) return null;
  const members: { key: string; lines: string[] }[] = [];
  let comments: string[] = [];
  let depth = 0;
  let r = open + 1;
  for (; r < lines.length; r++) {
    const l = lines[r]!;
    const t = l.trim();
    if (depth === 0) {
      if (/^[)}\]]/.test(t)) break;
      if (!t) continue;
      if (/^(\/\/|\/\*|\*)/.test(t)) {
        comments.push(l);
        continue;
      }
      const key = l.match(KEY)?.[1];
      // Un spread cambia el resultado si se mueve: no se ordena.
      if (!key || t.startsWith("...")) return null;
      members.push({ key, lines: [...comments, l] });
      comments = [];
    } else members.at(-1)!.lines.push(l);
    depth += delta(l);
    if (depth < 0) return null;
  }
  if (comments.length || depth !== 0 || members.length < 2 || r >= lines.length)
    return null;
  const lastOf = (m: { lines: string[] }) => m.lines.at(-1)!;
  if (members.some((m) => /\/\/|\/\*/.test(lastOf(m)))) return null;
  const sep = members
    .map((m) => lastOf(m).match(SEP)?.[0].trim())
    .find(Boolean);
  if (!sep) return null;
  const trailing = SEP.test(lastOf(members.at(-1)!));
  const sorted = [...members].sort((a, b) => cmp(a.key, b.key));
  if (sorted.every((m, i) => m === members[i])) return null;
  return {
    endLine: r,
    lines: sorted.flatMap((m, i) => {
      const out = [...m.lines];
      const last = out.pop()!.replace(SEP, "");
      return [
        ...out,
        i < sorted.length - 1 || trailing ? `${last}${sep}` : last,
      ];
    }),
    startLine: open + 2,
  };
}

/** `({ b, a }: Props)` en una sola línea. */
function sortInline(line: string): string | null {
  const m = line.match(
    /\{\s*([\w$]+(?:\s*[:=][^,{}()]+)?(?:\s*,\s*[\w$]+(?:\s*[:=][^,{}()]+)?)+)\s*,?\s*\}/,
  );
  if (!m) return null;
  const parts = m[1]!.split(",").map((p) => p.trim());
  const sorted = [...parts].sort((a, b) =>
    cmp(a.match(KEY)![1]!, b.match(KEY)![1]!),
  );
  if (sorted.join() === parts.join()) return null;
  return line.replace(m[1]!, sorted.join(", "));
}

/**
 * Quita el manejo de errores del view-model (la capa de red ya lo hace):
 * `x().catch(h)` → `void x()`, y `try { … } catch { … }` → el cuerpo del try
 * (si hay finally se conserva `try { … } finally { … }`).
 */
export function removeCatch(lines: string[], line: number): Patch | null {
  const l = lines[line - 1] ?? "";
  const at = l.indexOf(".catch(");
  if (at >= 0) {
    let depth = 0;
    let end = -1;
    for (let c = at + 6; c < l.length; c++) {
      if (l[c] === "(") depth++;
      else if (l[c] === ")" && --depth === 0) {
        end = c;
        break;
      }
    }
    if (end < 0) return null;
    let out = l.slice(0, at) + l.slice(end + 1);
    if (
      /^\s*[\w$.]+\(.*\);?\s*$/.test(out) &&
      !/^\s*(await|return|void)\b/.test(out)
    )
      out = out.replace(/^(\s*)/, "$1void ");
    return { endLine: line, lines: [out], startLine: line };
  }
  const catchRow = [0, -1, 1]
    .map((d) => line - 1 + d)
    .find((r) => /^\s*\}\s*catch\b/.test(lines[r] ?? ""));
  if (catchRow === undefined) return null;
  const ind = indentOf(lines[catchRow]!);
  let tryRow = catchRow - 1;
  while (
    tryRow >= 0 &&
    !(indentOf(lines[tryRow]!) === ind && lines[tryRow]!.trim() === "try {")
  ) {
    if (lines[tryRow]!.trim() && indentOf(lines[tryRow]!) < ind) return null;
    tryRow--;
  }
  let endRow = catchRow + 1;
  while (
    endRow < lines.length &&
    !(indentOf(lines[endRow]!) === ind && lines[endRow]!.trim().startsWith("}"))
  )
    endRow++;
  if (tryRow < 0 || endRow >= lines.length) return null;
  const closing = lines[endRow]!.trim();
  if (/^\}\s*finally\s*\{$/.test(closing))
    return {
      endLine: endRow + 1,
      lines: [lines[endRow]!],
      startLine: catchRow + 1,
    };
  if (closing !== "}") return null;
  const body = lines.slice(tryRow + 1, catchRow);
  const step = Math.min(...body.filter((b) => b.trim()).map(indentOf)) - ind;
  return {
    endLine: endRow + 1,
    lines: body.map((b) => b.slice(Math.min(step, indentOf(b)))),
    startLine: tryRow + 1,
  };
}

/**
 * Render mínimo del Markdown que soporta Bitbucket y que genera el revisor:
 * párrafos, **negritas**, `código`, > citas, tablas y bloques ``` (incluidos
 * ```suggestion y ```diff). Sin HTML crudo: todo pasa por React (sin XSS).
 */
import { Fragment, type ReactNode } from "react";

interface MarkdownPreviewProps {
  source: string;
}

type Block =
  | { kind: "code"; lang: string; text: string }
  | { kind: "quote"; text: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "p"; text: string };

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i]!))
        body.push(lines[i++]!);
      i++;
      blocks.push({
        kind: "code",
        lang: fence[1] ?? "",
        text: body.join("\n"),
      });
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith(">")) {
      const body: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">"))
        body.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: body.join(" ") });
      continue;
    }
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) {
        const cells = lines[i++]!.replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
      }
      blocks.push({ kind: "table", rows });
      continue;
    }
    const body: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(```|>|\|)/.test(lines[i]!)
    )
      body.push(lines[i++]!);
    blocks.push({ kind: "p", text: body.join(" ") });
  }
  return blocks;
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**"))
      out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`"))
      out.push(<code key={k++}>{t.slice(1, -1)}</code>);
    else out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const CodeBlock = ({ lang, text }: { lang: string; text: string }) => {
  const isDiff = lang === "diff" || lang === "suggestion";
  return (
    <pre>
      {lang === "suggestion" && (
        <div className="suggestion-head">
          Cambio sugerido · Aplicar sugerencia
        </div>
      )}
      <code>
        <div className="diff">
          {text.split("\n").map((l, idx) => {
            const kind =
              lang === "suggestion"
                ? "add"
                : isDiff && l.startsWith("+")
                  ? "add"
                  : isDiff && l.startsWith("-")
                    ? "del"
                    : "";
            const body = lang === "diff" && /^[+-]/.test(l) ? l.slice(1) : l;
            const sign =
              lang === "suggestion"
                ? "+"
                : lang === "diff"
                  ? l.charAt(0).replace(/[^+-]/, "")
                  : "";
            return (
              <div key={idx} className={`diff-line ${kind}`}>
                {isDiff && <span className="sign">{sign}</span>}
                <span
                  className="src"
                  style={isDiff ? undefined : { paddingLeft: 12 }}
                >
                  {body || " "}
                </span>
              </div>
            );
          })}
        </div>
      </code>
    </pre>
  );
};

export const InlineMarkdown = ({ text }: { text: string }) => (
  <p className="md-inline">{inline(text)}</p>
);

export const MarkdownPreview = ({ source }: MarkdownPreviewProps) => (
  <div className="md">
    {parseBlocks(source).map((b, i) => (
      <Fragment key={i}>
        {b.kind === "p" && <p>{inline(b.text)}</p>}
        {b.kind === "quote" && <blockquote>{inline(b.text)}</blockquote>}
        {b.kind === "code" && <CodeBlock lang={b.lang} text={b.text} />}
        {b.kind === "table" && (
          <table>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) =>
                    ri === 0 ? (
                      <th key={ci}>{inline(c)}</th>
                    ) : (
                      <td key={ci}>{inline(c)}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Fragment>
    ))}
  </div>
);

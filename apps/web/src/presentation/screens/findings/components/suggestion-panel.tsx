/**
 * Pestaña "Cambio sugerido": parche propuesto (regla, Copilot o manual),
 * código señalado y ejemplos incorrecto/correcto de la regla. La propuesta se puede editar
 * y descargar; nunca se aplica sobre el archivo del repositorio.
 */
import { useState } from "react";
import type { SuggestionOrigin } from "@rnr/shared";
import type { FindingDomainModel } from "../../../../domain/model/review.domain-model.ts";
import { CheckIcon, CrossIcon } from "../../../shared/components/icons.tsx";
import type { SuggestionInput } from "../findings.view-model.ts";

interface SuggestionPanelProps {
  busy: boolean;
  fileLines: string[];
  fileUrl: (path: string, line?: number) => string | null;
  finding: FindingDomainModel;
  onDownloadDiff: () => void;
  onDownloadExample: () => void;
  onSave: (s: SuggestionInput | null) => Promise<boolean>;
}

const ORIGIN_LABEL: Record<SuggestionOrigin, string> = {
  ai: "Propuesta de Copilot",
  manual: "Propuesta editada por ti",
  rule: "Parche derivado de la regla (corrección mecánica)",
};

export const SuggestionPanel = ({
  busy,
  fileLines,
  fileUrl,
  finding: f,
  onDownloadDiff,
  onDownloadExample,
  onSave,
}: SuggestionPanelProps) => {
  const [editing, setEditing] = useState(false);
  const [range, setRange] = useState({
    end: f.suggestion?.endLine ?? f.line,
    start: f.suggestion?.startLine ?? f.line,
  });
  const [text, setText] = useState("");

  const startEdit = () => {
    const start = f.suggestion?.startLine ?? f.line;
    const end = f.suggestion?.endLine ?? f.line;
    setRange({ end, start });
    setText(
      f.suggestion?.replacement ?? fileLines.slice(start - 1, end).join("\n"),
    );
    setEditing(true);
  };

  const changeRange = (key: "end" | "start", value: number) => {
    const next = {
      ...range,
      [key]: Math.max(1, Math.min(fileLines.length || 1, value || 1)),
    };
    if (next.end < next.start) next.end = next.start;
    // Si aún no se tocó el texto, se recarga con las líneas del nuevo rango.
    if (text === fileLines.slice(range.start - 1, range.end).join("\n"))
      setText(fileLines.slice(next.start - 1, next.end).join("\n"));
    setRange(next);
  };

  const save = async () => {
    if (
      await onSave({
        endLine: range.end,
        replacement: text,
        startLine: range.start,
      })
    )
      setEditing(false);
  };

  const flagged = fileLines.slice(f.line - 1, f.line).join("\n");
  const preview = editing
    ? {
        added: text.split("\n"),
        removed: fileLines.slice(range.start - 1, range.end),
        start: range.start,
      }
    : null;

  return (
    <div className="stack" style={{ padding: "12px 16px", gap: 12 }}>
      <div className="row small" style={{ justifyContent: "space-between" }}>
        <b>
          {editing
            ? "Editando propuesta"
            : f.suggestion && f.suggestionOrigin
              ? ORIGIN_LABEL[f.suggestionOrigin]
              : "Sin parche automático: compáralo con el ejemplo de la regla"}
        </b>
        <span className="xsmall muted">
          No modifica el archivo del repositorio; se usa en el comentario y en
          la descarga.
        </span>
      </div>

      {editing && preview ? (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row small">
            <label htmlFor="sg-start">Reemplaza de la línea</label>
            <input
              id="sg-start"
              className="input mono"
              style={{ width: 90, minHeight: 34 }}
              type="number"
              min={1}
              max={fileLines.length}
              value={range.start}
              onChange={(e) => changeRange("start", Number(e.target.value))}
            />
            <label htmlFor="sg-end">a la</label>
            <input
              id="sg-end"
              className="input mono"
              style={{ width: 90, minHeight: 34 }}
              type="number"
              min={range.start}
              max={fileLines.length}
              value={range.end}
              onChange={(e) => changeRange("end", Number(e.target.value))}
            />
          </div>
          <label htmlFor="sg-text" className="sr-only">
            Código propuesto
          </label>
          <textarea
            id="sg-text"
            className="textarea mono"
            rows={Math.min(18, Math.max(4, text.split("\n").length + 1))}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            autoFocus
          />
          <DiffView
            added={preview.added}
            removed={preview.removed}
            start={preview.start}
          />
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={() => void save()}
              disabled={busy}
            >
              Guardar propuesta
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setEditing(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : f.suggestion ? (
        <DiffView
          added={f.suggestion.replacement.split("\n")}
          removed={f.suggestion.original}
          start={f.suggestion.startLine}
        />
      ) : (
        <div className="stack" style={{ gap: 4 }}>
          <span className="xsmall muted">Código señalado (línea {f.line})</span>
          <pre className="diff example-block">{flagged || f.text}</pre>
        </div>
      )}

      {!editing &&
        f.related.map((r) => (
          <div key={r.file} className="stack" style={{ gap: 4 }}>
            <span className="xsmall">
              <b>También en</b>{" "}
              <a
                className="mono"
                href={fileUrl(r.file) ?? undefined}
                target="_blank"
                rel="noreferrer"
              >
                {r.file}
              </a>
              {r.note && <span className="muted"> · {r.note}</span>}
            </span>
            <pre className="diff example-block good">{r.code}</pre>
          </div>
        ))}

      {(f.incorrectExample || f.example) && (
        <div className="example-grid">
          {f.incorrectExample && (
            <div className="stack" style={{ gap: 4 }}>
              <span className="example-label bad">
                <CrossIcon size={13} /> Lo que la regla pide evitar
              </span>
              <pre className="diff example-block bad">{f.incorrectExample}</pre>
            </div>
          )}
          {f.example && (
            <div className="stack" style={{ gap: 4 }}>
              <span className="example-label good">
                <CheckIcon size={13} /> Cómo lo pide la regla
              </span>
              <pre className="diff example-block good">{f.example}</pre>
            </div>
          )}
        </div>
      )}

      {!editing && (
        <div className="row">
          <button type="button" className="btn" onClick={startEdit}>
            {f.suggestion ? "Editar propuesta" : "Proponer cambio"}
          </button>
          {f.suggestion && (
            <button type="button" className="btn" onClick={onDownloadDiff}>
              Descargar .diff
            </button>
          )}
          <button
            type="button"
            className="btn ghost"
            onClick={onDownloadExample}
            disabled={!f.example && !f.incorrectExample}
          >
            Descargar ejemplo de la regla
          </button>
          {f.suggestion && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => void onSave(null)}
              disabled={busy}
            >
              Quitar propuesta
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const DiffView = ({
  added,
  removed,
  start,
}: {
  added: string[];
  removed: string[];
  start: number;
}) => (
  <div className="diff" aria-label="Diff sugerido">
    {removed.map((l, i) => (
      <div key={`o${i}`} className="diff-line del">
        <span className="ln">{start + i}</span>
        <span className="sign">-</span>
        <span className="src">{l || " "}</span>
      </div>
    ))}
    {added.map((l, i) => (
      <div key={`n${i}`} className="diff-line add">
        <span className="ln" />
        <span className="sign">+</span>
        <span className="src">{l || " "}</span>
      </div>
    ))}
  </div>
);

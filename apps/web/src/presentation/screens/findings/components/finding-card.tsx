/**
 * Tarjeta del hallazgo insertada debajo de la línea: explicación, parche
 * sugerido, vista exacta de cómo se verá en Bitbucket, Markdown editable y
 * acciones de revisión.
 */
import { useState } from "react";
import type { AiMode } from "@rnr/shared";
import type { FindingDomainModel } from "../../../../domain/model/review.domain-model.ts";
import { SeverityBadge } from "../../../shared/components/badges.tsx";
import {
  CheckIcon,
  CrossIcon,
  SparkIcon,
} from "../../../shared/components/icons.tsx";
import {
  InlineMarkdown,
  MarkdownPreview,
} from "../../../shared/components/markdown-preview.tsx";
import { strings } from "../../../values/strings.ts";
import type { FindingTab, SuggestionInput } from "../findings.view-model.ts";
import { SuggestionPanel } from "./suggestion-panel.tsx";

interface FindingCardProps {
  aiMode: AiMode;
  busy: string | null;
  draft: string;
  editing: boolean;
  fileLines: string[];
  fileUrl: (path: string, line?: number) => string | null;
  finding: FindingDomainModel;
  onAccept: () => void;
  onCancelEdit: () => void;
  onDiscard: () => void;
  onDownloadDiff: () => void;
  onDownloadExample: () => void;
  onDraft: (v: string) => void;
  onEdit: () => void;
  onGenerate: (instruction?: string) => void;
  onPending: () => void;
  onReset: () => void;
  onSave: () => void;
  onSaveSuggestion: (s: SuggestionInput | null) => Promise<boolean>;
  onTab: (t: FindingTab) => void;
  tab: FindingTab;
}

const TABS: { id: FindingTab; label: string }[] = [
  { id: "code", label: "Cambio sugerido" },
  { id: "bitbucket", label: "Vista en Bitbucket" },
  { id: "markdown", label: "Markdown" },
];

export const FindingCard = (p: FindingCardProps) => {
  const f = p.finding;
  const [instruction, setInstruction] = useState("");
  const canAi = p.aiMode === "bridge";
  const isAccepted = f.status === "accepted";
  const isEdited = f.status === "edited";
  const isDiscarded = f.status === "discarded";
  const decided = f.status !== "pending";
  const btnClass = (active: boolean, base: string) =>
    !decided ? base : active ? `btn chosen ${f.status}` : "btn quiet";

  return (
    <section
      className={`inline-card sev-${strings.severityClass[f.severity]} decided-${f.status}`}
      aria-label="Hallazgo en línea"
    >
      <header className="inline-card-head">
        <SeverityBadge severity={f.severity} />
        <span className="inline-card-line">Línea {f.line}</span>
        <span className="mono xsmall muted">{f.ruleId}</span>
      </header>
      {decided && (
        <div className={`decision-banner ${f.status}`} role="status">
          {isDiscarded ? <CrossIcon size={16} /> : <CheckIcon size={16} />}
          <b>{strings.status[f.status]}</b>
          <span>
            {isDiscarded
              ? "No se publicará en Bitbucket."
              : "Se publicará en Bitbucket."}
          </span>
        </div>
      )}
      <div className="stack" style={{ padding: "14px 16px", gap: 8 }}>
        <InlineMarkdown text={f.explanation} />
        <div className="row xsmall muted">
          <span>{strings.verdict[f.verdict]}</span>
          <span>· {strings.aiSource[f.aiSource]}</span>
          {f.heuristic && <span>· heurístico</span>}
          {!f.inDiff && (
            <span
              className="pill high"
              title="El problema está en código que no se modificó en este cambio; se publica como comentario de archivo"
            >
              fuera de las líneas cambiadas
            </span>
          )}
          {f.edited && <span className="pill edited">comentario editado</span>}
          {f.autoDiscarded && f.status === "discarded" && (
            <span
              className="pill"
              title="Ya se había descartado en este repositorio (misma regla, archivo y línea de código). Restáuralo para que vuelva a aparecer en las siguientes revisiones."
            >
              descartado antes en este repo
            </span>
          )}
          {f.inherited && (
            <span
              className="pill"
              title="Se analizó en una revisión anterior de este PR; se conserva su decisión"
            >
              de revisión anterior
            </span>
          )}
          {f.published && (
            <span
              className="pill accepted"
              title="Ya está en Bitbucket; no se vuelve a enviar"
            >
              ya publicado
            </span>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Vista de la sugerencia">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="tab"
            aria-selected={p.tab === t.id && !p.editing}
            onClick={() => {
              p.onCancelEdit();
              p.onTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {p.editing ? (
        <div className="stack" style={{ padding: "12px 16px" }}>
          <label htmlFor="draft" className="label">
            Editar comentario (Markdown que se enviará a Bitbucket)
          </label>
          <textarea
            id="draft"
            className="textarea"
            rows={12}
            value={p.draft}
            onChange={(e) => p.onDraft(e.target.value)}
            autoFocus
          />
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={p.onSave}
              disabled={p.busy === "save"}
            >
              Guardar cambios
            </button>
            <button type="button" className="btn" onClick={p.onCancelEdit}>
              {strings.common.cancel}
            </button>
            {f.edited && (
              <button type="button" className="btn ghost" onClick={p.onReset}>
                Volver al comentario automático
              </button>
            )}
          </div>
          <div className="card" style={{ overflow: "hidden" }}>
            <div
              className="xsmall muted"
              style={{
                padding: "6px 12px",
                borderBottom: "1px solid var(--line)",
              }}
            >
              Vista previa en vivo
            </div>
            <div className="bb-comment">
              <span className="avatar">RN</span>
              <MarkdownPreview source={p.draft} />
            </div>
          </div>
        </div>
      ) : (
        <>
          {p.tab === "code" && (
            <SuggestionPanel
              busy={p.busy === "suggestion"}
              fileLines={p.fileLines}
              fileUrl={p.fileUrl}
              finding={f}
              onDownloadDiff={p.onDownloadDiff}
              onDownloadExample={p.onDownloadExample}
              onSave={p.onSaveSuggestion}
            />
          )}
          {p.tab === "bitbucket" && (
            <div className="bb-comment">
              <span className="avatar">RN</span>
              <div className="stack" style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <span className="small">
                  <b>Revisor RN</b>{" "}
                  <span className="muted">
                    comentó en {f.file.split("/").pop()} · línea {f.line}
                  </span>
                </span>
                <MarkdownPreview source={f.commentMarkdown} />
              </div>
            </div>
          )}
          {p.tab === "markdown" && (
            <pre
              className="mono"
              style={{
                margin: 0,
                padding: "12px 16px",
                fontSize: 12.5,
                whiteSpace: "pre-wrap",
                background: "var(--code-bg)",
              }}
            >
              {f.commentMarkdown}
            </pre>
          )}
        </>
      )}

      {canAi && !p.editing && (
        <div
          className="row"
          style={{ padding: "10px 16px", borderTop: "1px solid var(--line)" }}
        >
          <label htmlFor="ai-instr" className="sr-only">
            Instrucción para Copilot
          </label>
          <input
            id="ai-instr"
            className="input"
            style={{ flex: "1 1 260px", minHeight: 40 }}
            placeholder="Instrucción opcional para Copilot (ej. usa el mapper existente)"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={() => p.onGenerate(instruction || undefined)}
            disabled={p.busy === "ai"}
          >
            {p.busy === "ai" ? <span className="spinner" /> : <SparkIcon />}{" "}
            {f.suggestion ? "Regenerar con Copilot" : "Generar con Copilot"}
          </button>
        </div>
      )}

      <div className="actions">
        <button
          type="button"
          className={btnClass(isAccepted, "btn success")}
          onClick={p.onAccept}
          disabled={!!p.busy}
          aria-pressed={isAccepted}
        >
          {isAccepted && <CheckIcon size={14} />}
          {isAccepted ? "Aceptado" : "Aceptar"}
        </button>
        <button
          type="button"
          className={btnClass(isEdited, "btn")}
          onClick={p.onEdit}
          disabled={p.editing}
          aria-pressed={isEdited}
        >
          {isEdited && <CheckIcon size={14} />}
          {isEdited ? "Editado" : "Editar"}
        </button>
        <button
          type="button"
          className={btnClass(isDiscarded, "btn danger-outline")}
          onClick={p.onDiscard}
          disabled={!!p.busy}
          aria-pressed={isDiscarded}
        >
          {isDiscarded && <CrossIcon size={14} />}
          {isDiscarded ? "Descartado" : "Descartar"}
        </button>
        {f.status !== "pending" && (
          <button type="button" className="btn ghost" onClick={p.onPending}>
            Marcar pendiente
          </button>
        )}
      </div>
    </section>
  );
};

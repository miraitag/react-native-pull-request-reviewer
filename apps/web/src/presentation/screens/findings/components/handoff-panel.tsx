/**
 * Modo handoff: copiar el paquete a Copilot Chat y pegar su respuesta JSON.
 */
import { useCallback, useState } from "react";
import { useDependencies } from "../../../../core/di/dependencies.provider.tsx";
import type { HandoffPacketDomainModel } from "../../../../domain/model/review.domain-model.ts";
import { strings } from "../../../values/strings.ts";

interface HandoffPanelProps {
  mock: boolean;
  onImported: () => void;
  reviewId: string;
}

export const HandoffPanel = ({
  mock,
  onImported,
  reviewId,
}: HandoffPanelProps) => {
  const { reviewGateway } = useDependencies();
  const [open, setOpen] = useState(false);
  const [packet, setPacket] = useState<HandoffPacketDomainModel | null>(null);
  const [json, setJson] = useState("");
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const prepare = useCallback(async () => {
    setOpen(true);
    const r = await reviewGateway.getHandoff(reviewId);
    if (r.ok) setPacket(r.value);
    else setMessage({ kind: "error", text: r.error.message });
  }, [reviewGateway, reviewId]);

  const copy = useCallback(async () => {
    if (!packet) return;
    await navigator.clipboard.writeText(packet.prompt).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }, [packet]);

  const sample = useCallback(async () => {
    const r = await reviewGateway.getHandoffSample(reviewId);
    if (r.ok) setJson(r.value);
  }, [reviewGateway, reviewId]);

  const doImport = useCallback(async () => {
    const r = await reviewGateway.importHandoff(reviewId, json);
    if (!r.ok) {
      setMessage({ kind: "error", text: r.error.message });
      return;
    }
    setMessage({
      kind: "ok",
      text: `${r.value.applied} respuestas aplicadas${r.value.ignored ? ` · ${r.value.ignored} ignoradas` : ""}.`,
    });
    setJson("");
    onImported();
  }, [json, onImported, reviewGateway, reviewId]);

  return (
    <section
      className="card card-pad stack"
      aria-label="Copilot Chat (handoff)"
    >
      <div className="row">
        <div style={{ flex: "1 1 320px" }}>
          <b>Copilot Chat (handoff)</b>
          <div className="small muted">
            Copia el paquete a Copilot Chat, y pega aquí su respuesta JSON. Los
            hallazgos ya son revisables mientras tanto.
          </div>
        </div>
        {!open && (
          <button type="button" className="btn primary" onClick={prepare}>
            Preparar para Copilot
          </button>
        )}
      </div>
      {open && (
        <>
          {packet && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row small">
                <span className="muted" style={{ flex: 1 }}>
                  {packet.findingCount} candidatos · guardado en{" "}
                  <span className="mono">{packet.fileName}</span>
                </span>
                <button type="button" className="btn" onClick={copy}>
                  {copied ? strings.common.copied : "Copiar paquete"}
                </button>
              </div>
              <label htmlFor="handoff-prompt" className="sr-only">
                Paquete para Copilot
              </label>
              <textarea
                id="handoff-prompt"
                className="textarea"
                rows={6}
                readOnly
                value={packet.prompt}
              />
            </div>
          )}
          <label htmlFor="handoff-json" className="label">
            Respuesta de Copilot (JSON)
          </label>
          <textarea
            id="handoff-json"
            className="textarea"
            rows={6}
            placeholder='{"results":[{"id":"…","verdict":"confirmed","title":"…","explanation":"…","suggestion":null}]}'
            value={json}
            onChange={(e) => setJson(e.target.value)}
          />
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={doImport}
              disabled={json.trim().length < 2}
            >
              Importar respuesta
            </button>
            {mock && (
              <button type="button" className="btn ghost" onClick={sample}>
                Usar respuesta de ejemplo (mock)
              </button>
            )}
          </div>
        </>
      )}
      {message && (
        <div className={`alert ${message.kind}`} role="status">
          {message.text}
        </div>
      )}
    </section>
  );
};

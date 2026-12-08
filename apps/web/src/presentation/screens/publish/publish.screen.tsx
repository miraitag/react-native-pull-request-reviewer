import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import type { CommentTarget } from "@rnr/shared";
import { useAppConfig } from "../../../core/config/app-config.provider.tsx";
import { AppShell } from "../../shared/components/app-shell.tsx";
import { SeverityDot, StatusBadge } from "../../shared/components/badges.tsx";
import { ExternalIcon } from "../../shared/components/icons.tsx";
import { MarkdownPreview } from "../../shared/components/markdown-preview.tsx";
import { useFocusTrap } from "../../shared/components/use-focus-trap.ts";
import { usePublishScreenViewModel } from "./publish.view-model.ts";

const bannerStyle = {
  alignItems: "center",
  display: "flex",
  gap: 12,
  justifyContent: "space-between",
} as const;

const TARGETS: { hint: string; id: CommentTarget; label: string }[] = [
  {
    hint: "Usa el PR si el commit pertenece a uno; si no, el commit.",
    id: "auto",
    label: "Automático (recomendado)",
  },
  {
    hint: "En el PR, con botón «Aplicar sugerencia» en Bitbucket.",
    id: "pull-request",
    label: "Pull request",
  },
  {
    hint: "Sólo en la vista del commit; no aparece en el PR.",
    id: "commit",
    label: "Commit",
  },
];

export const PublishScreen = () => {
  const { id = "" } = useParams();
  const vm = usePublishScreenViewModel(id);
  const mock = useAppConfig().config?.useMock ?? false;
  const { closeNotice, closeSendError, notice, sendError } = vm;
  const errorRef = useFocusTrap<HTMLDivElement>(!!sendError);
  const noticeRef = useFocusTrap<HTMLDivElement>(!!notice);

  // Escape cierra el diálogo abierto (no el de "enviando": no se puede cancelar).
  useEffect(() => {
    if (!notice && !sendError) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (sendError) closeSendError();
      else closeNotice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeNotice, closeSendError, notice, sendError]);

  return (
    <AppShell published={vm.published}>
      {vm.sending && (
        <div className="modal-backdrop" aria-busy="true">
          <div
            className="modal card card-pad stack"
            role="alertdialog"
            aria-modal="true"
            aria-live="assertive"
            style={{ alignItems: "center", textAlign: "center" }}
          >
            <span className="spinner lg" />
            <h2 style={{ fontSize: 18 }}>
              {vm.dryRun
                ? "Generando simulación…"
                : `Enviando ${vm.selectedCount} comentarios a Bitbucket…`}
            </h2>
            <p className="small muted" style={{ margin: 0 }}>
              No cierres ni recargues esta página hasta que termine.
            </p>
          </div>
        </div>
      )}
      {vm.sendError && (
        <div className="modal-backdrop" onClick={vm.closeSendError}>
          <div
            ref={errorRef}
            className="modal card card-pad stack error"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="publish-error-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="publish-error-title" style={{ fontSize: 20 }}>
              No se pudo enviar
            </h2>
            <p style={{ margin: 0 }}>
              Ningún comentario se publicó. Revisa el detalle e inténtalo de
              nuevo.
            </p>
            <div className="alert error small">{vm.sendError}</div>
            <div className="row">
              <Link className="btn" to="/settings">
                Revisar configuración
              </Link>
              <button type="button" className="btn" onClick={vm.closeSendError}>
                Cerrar
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => void vm.send()}
                autoFocus
              >
                Reintentar
              </button>
            </div>
          </div>
        </div>
      )}
      {vm.notice && (
        <div className="modal-backdrop" onClick={vm.closeNotice}>
          <div
            ref={noticeRef}
            className={`modal card card-pad stack ${vm.notice.errors.length ? "error" : "ok"}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="publish-notice-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="publish-notice-title" style={{ fontSize: 20 }}>
              {vm.notice.errors.length
                ? "Envío con errores"
                : "Enviado a Bitbucket"}
            </h2>
            <p style={{ margin: 0 }}>
              {vm.notice.posted} de {vm.notice.payloads.length} comentarios
              publicados en{" "}
              {vm.notice.target === "pull-request" ? "el PR" : "el commit"}.
              {vm.notice.errors.length
                ? ` ${vm.notice.errors.length} con error:`
                : ""}
            </p>
            {vm.notice.errors.length > 0 && (
              <ul
                className="alert error small"
                style={{
                  margin: 0,
                  paddingLeft: 28,
                  maxHeight: 180,
                  overflow: "auto",
                }}
              >
                {vm.notice.errors.map((e, i) => (
                  <li key={i}>{e.message}</li>
                ))}
              </ul>
            )}
            <div className="row">
              {vm.review && (
                <a
                  className="btn"
                  href={vm.review.webUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir en Bitbucket <ExternalIcon />
                </a>
              )}
              <button
                type="button"
                className="btn primary"
                onClick={vm.closeNotice}
                autoFocus
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
      <main className="page">
        <div className="stack" style={{ gap: 6 }}>
          <h1 style={{ fontSize: 28 }}>
            Revisión final antes de enviar a Bitbucket
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {vm.review?.kind === "pull-request" ? "PR" : "Commit"}{" "}
            <span className="mono" style={{ color: "var(--text)" }}>
              {vm.review?.kind === "pull-request"
                ? `#${vm.review.pullRequestId}`
                : vm.review?.shortId}
            </span>{" "}
            · sólo se envían los hallazgos aceptados o editados que estén
            marcados. Lo descartado queda guardado localmente.
          </p>
        </div>
        {vm.published && (
          <div className="alert ok" role="status">
            <b>Esta revisión ya se envió a Bitbucket.</b> Volver a enviar
            duplicaría los comentarios.
          </div>
        )}
        {vm.completed ? (
          <div className="alert ok" role="status" style={bannerStyle}>
            <b>Revisión finalizada sin hallazgos.</b>
            <button
              type="button"
              className="btn"
              onClick={() => void vm.toggleCompleted()}
            >
              Reabrir
            </button>
          </div>
        ) : (
          vm.canComplete && (
            <div className="alert info" role="status" style={bannerStyle}>
              <span>
                <b>No hay hallazgos para enviar.</b> Puedes cerrar la revisión
                sin publicar comentarios.
              </span>
              <button
                type="button"
                className="btn primary"
                onClick={() => void vm.toggleCompleted()}
              >
                Finalizar sin hallazgos
              </button>
            </div>
          )
        )}
        {vm.error && (
          <div className="alert error" role="alert">
            {vm.error}
          </div>
        )}

        <div className="two-col">
          <section
            className="main"
            aria-label="Comentarios por archivo"
            style={{ gap: 14 }}
          >
            <div className="row">
              <span className="pill accepted">
                {vm.counts.accepted} aceptados
              </span>
              <span className="pill edited">{vm.counts.edited} editados</span>
              <span className="pill discarded">
                {vm.counts.discarded} descartados
              </span>
              <span className="pill pending">
                {vm.counts.pending} pendientes
              </span>
              {vm.counts.published > 0 && (
                <span
                  className="pill accepted"
                  title="Publicados en un envío o revisión anterior; no se reenvían"
                >
                  {vm.counts.published} ya publicados
                </span>
              )}
              {vm.counts.pending > 0 && (
                <Link className="small" to={`/reviews/${id}/findings`}>
                  Terminar de revisar
                </Link>
              )}
            </div>
            {vm.groups.length === 0 && (
              <div className="card empty">
                Todavía no hay hallazgos aprobados. Acepta o edita hallazgos en{" "}
                <Link to={`/reviews/${id}/findings`}>Hallazgos</Link>.
              </div>
            )}
            {vm.groups.map((g) => (
              <div key={g.path} className="card">
                <div className="file-group-head">
                  <span
                    className="mono"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                    title={g.path}
                  >
                    <a
                      href={vm.fileUrl(g.path) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {g.path}
                    </a>
                  </span>
                  <span className="muted">{g.items.length} comentarios</span>
                </div>
                {g.items.map((f) => (
                  <div
                    key={f.id}
                    className={`pub-row${f.included ? "" : " off"}`}
                  >
                    <input
                      type="checkbox"
                      checked={f.included}
                      onChange={() => vm.toggle(f.id)}
                      aria-label={`Incluir comentario de la línea ${f.line}`}
                      style={{
                        width: 18,
                        height: 18,
                        accentColor: "var(--accent)",
                      }}
                    />
                    <span className="mono xsmall muted" style={{ width: 44 }}>
                      L{f.line}
                    </span>
                    <SeverityDot severity={f.severity} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      {f.ruleTitle}
                      {!f.inDiff && (
                        <span className="xsmall muted">
                          {" "}
                          · comentario de archivo
                        </span>
                      )}
                    </span>
                    <StatusBadge status={f.status} />
                    <Link
                      className="small"
                      to={`/reviews/${id}/findings?f=${f.id}`}
                    >
                      Abrir
                    </Link>
                  </div>
                ))}
              </div>
            ))}
          </section>

          <aside className="aside publish-aside" aria-label="Opciones de envío">
            <div className="card card-pad stack">
              <div className="stack" style={{ gap: 6 }}>
                <h2 style={{ fontSize: 15 }}>1 · Modo</h2>
                <div
                  className="segmented"
                  role="radiogroup"
                  aria-label="Modo de envío"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={vm.dryRun}
                    className={vm.dryRun ? "on" : ""}
                    onClick={() => vm.setDryRun(true)}
                  >
                    Simular
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!vm.dryRun}
                    className={!vm.dryRun ? "on real" : ""}
                    onClick={() => vm.setDryRun(false)}
                  >
                    Publicar
                  </button>
                </div>
                <span className="xsmall muted">
                  {vm.dryRun
                    ? "Sólo muestra qué se enviaría. No llama a la API de Bitbucket."
                    : "Publica los comentarios en Bitbucket con tu token."}
                </span>
                {!vm.dryRun && mock && (
                  <div className="alert info small">
                    Estás en modo mock: el envío no llega a Bitbucket real.{" "}
                    <Link to="/settings">Cambiar en Configuración</Link>
                  </div>
                )}
              </div>

              <div className="stack" style={{ gap: 6 }}>
                <h2 style={{ fontSize: 15 }}>2 · Dónde se comenta</h2>
                {vm.review?.kind === "pull-request" ? (
                  <span className="small">
                    En el <b>PR #{vm.review.pullRequestId}</b>. Al revisar un PR
                    completo, los comentarios siempre van al PR.
                  </span>
                ) : (
                  TARGETS.map((t) => {
                    const disabled =
                      t.id === "pull-request" &&
                      vm.review?.pullRequestId == null;
                    return (
                      <label
                        key={t.id}
                        className={`option-card${vm.target === t.id ? " on" : ""}${disabled ? " disabled" : ""}`}
                      >
                        <input
                          type="radio"
                          name="target"
                          checked={vm.target === t.id}
                          onChange={() => vm.setTarget(t.id)}
                          disabled={disabled}
                        />
                        <span>
                          <b>{t.label}</b>
                          <span className="xsmall muted">
                            {disabled ? "Este commit no tiene PR." : t.hint}
                          </span>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <label className="option-card">
                <input
                  type="checkbox"
                  checked={vm.includeSummary}
                  onChange={(e) => vm.setIncludeSummary(e.target.checked)}
                />
                <span>
                  <b>Agregar comentario de resumen</b>
                  <span className="xsmall muted">
                    Un comentario general con el conteo por categoría y
                    severidad.
                  </span>
                </span>
              </label>

              <div className="send-summary small">
                <span>
                  {vm.selectedCount} comentarios
                  {vm.includeSummary && vm.selectedCount ? " + resumen" : ""}
                </span>
                <span>
                  → <b>{vm.resolvedTarget}</b>
                </span>
              </div>

              <button
                type="button"
                className={`btn lg ${vm.dryRun ? "" : "primary"}`}
                onClick={() => void vm.send()}
                disabled={
                  !vm.selectedCount ||
                  vm.sending ||
                  (vm.published && !vm.dryRun)
                }
              >
                {vm.sending ? <span className="spinner" /> : null}
                {vm.dryRun
                  ? `Ver simulación (${vm.selectedCount})`
                  : vm.published
                    ? "Ya enviado a Bitbucket"
                    : `Enviar ${vm.selectedCount} a Bitbucket`}
              </button>
            </div>
          </aside>
        </div>

        {vm.result && (
          <section className="stack" aria-label="Resultado del envío">
            <div
              className={`alert ${vm.result.errors.length ? "error" : vm.result.dryRun ? "info" : "ok"}`}
              role="status"
            >
              <b>
                {vm.result.dryRun
                  ? `Simulación: se enviarían ${vm.result.payloads.length} comentarios a ${vm.result.target === "pull-request" ? "el PR" : "el commit"}. Nada se envió.`
                  : `${vm.result.posted} de ${vm.result.payloads.length} comentarios publicados${vm.result.errors.length ? ` · ${vm.result.errors.length} con error` : ""}.`}
              </b>
              {vm.result.dryRun && (
                <div className="small">
                  Si se ve bien, cambia a <b>Publicar</b> y vuelve a presionar
                  el botón.
                </div>
              )}
              {vm.result.errors.map((e, i) => (
                <div key={i} className="small">
                  {e.message}
                </div>
              ))}
              {!vm.result.dryRun && vm.review && (
                <div>
                  <a href={vm.review.webUrl} target="_blank" rel="noreferrer">
                    Abrir en Bitbucket <ExternalIcon />
                  </a>
                </div>
              )}
            </div>
            {vm.result.payloads.map((p, i) => {
              const body = p.body as {
                anchor?: { line?: number; path?: string };
                text: string;
              };
              return (
                <details key={i} className="card payload-item" open={i === 0}>
                  <summary className="file-group-head">
                    <span className="mono" style={{ flex: 1, minWidth: 0 }}>
                      {body.anchor?.path ? (
                        <a
                          href={
                            vm.fileUrl(body.anchor.path, body.anchor.line) ??
                            undefined
                          }
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {`${body.anchor.path}${body.anchor.line ? ` · L${body.anchor.line}` : " · archivo"}`}
                        </a>
                      ) : (
                        "Comentario de resumen"
                      )}
                    </span>
                  </summary>
                  <div className="bb-comment">
                    <span className="avatar">RN</span>
                    <MarkdownPreview source={body.text} />
                  </div>
                  <details className="payload-raw">
                    <summary className="xsmall muted">
                      Ver petición a la API
                    </summary>
                    <pre className="payload mono">
                      {`POST ${p.url.replace(/^https?:\/\/[^/]+/, "")}\n\n${JSON.stringify(p.body, null, 2)}`}
                    </pre>
                  </details>
                </details>
              );
            })}
          </section>
        )}
      </main>
    </AppShell>
  );
};

import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../../shared/components/app-shell.tsx";
import {
  AlertIcon,
  CheckIcon,
  CrossIcon,
  DotIcon,
  MinusIcon,
} from "../../shared/components/icons.tsx";
import { strings } from "../../values/strings.ts";
import { useNewReviewScreenViewModel } from "./new-review.view-model.ts";

const STEP_MARK: Record<string, ReactNode> = {
  done: <CheckIcon size={13} />,
  error: <AlertIcon size={13} />,
  running: <DotIcon size={14} />,
  skipped: <MinusIcon size={13} />,
  todo: null,
};
const LOG_MARK: Record<string, ReactNode> = {
  error: <CrossIcon size={12} className="log-icon" />,
  info: null,
  warn: <AlertIcon size={12} className="log-icon" />,
};

const formatDuration = (ms: number | null) =>
  ms === null ? "" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export const NewReviewScreen = () => {
  const vm = useNewReviewScreenViewModel();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void vm.submit();
  };

  return (
    <AppShell>
      <main className="page narrow">
        <section className="hero stack">
          <h1>
            Revisa un pull request contra tus skills de auditoría
          </h1>
          <p className="muted">
            El escáner local encuentra los candidatos sin gastar tokens. Nada
            se publica en Bitbucket hasta que lo apruebes.
          </p>
        </section>

        <form className="card card-pad stack" onSubmit={onSubmit}>
          <label htmlFor="commit-url" className="label">
            URL del pull request en Bitbucket
          </label>
          <div className="row">
            <input
              id="commit-url"
              className="input mono"
              style={{ flex: "1 1 480px" }}
              type="url"
              placeholder="https://bitbucket.agile.bns/projects/KEY/repos/repo/pull-requests/<n>/overview"
              value={vm.url}
              onChange={(e) => vm.setUrl(e.target.value)}
              autoComplete="off"
            />
            <button
              type="submit"
              className="btn primary lg"
              disabled={!vm.canSubmit}
            >
              Analizar PR
            </button>
          </div>
          <div className="row small muted">
            {vm.parsed ? (
              <span>
                Detectado: proyecto <b className="mono">{vm.parsed.project}</b>{" "}
                · repo <b className="mono">{vm.parsed.repo}</b>
                {vm.parsed.commitId === null ? (
                  <>
                    {" "}
                    · PR <b>#{vm.parsed.pullRequestId}</b>{" "}
                    {vm.previousPrReview && vm.incremental
                      ? `(sólo commits nuevos desde ${vm.previousPrReview.commitId.slice(0, 7)})`
                      : "(diff completo)"}
                  </>
                ) : (
                  <>
                    {" "}
                    · sólo el commit{" "}
                    <b className="mono">{vm.parsed.commitId.slice(0, 7)}</b>
                    {vm.parsed.pullRequestId !== null && (
                      <>
                        {" "}
                        del PR <b>#{vm.parsed.pullRequestId}</b>
                      </>
                    )}
                  </>
                )}
              </span>
            ) : vm.url ? (
              <span style={{ color: "var(--crit)" }}>
                No parece una URL de pull request
                (…/projects/KEY/repos/repo/pull-requests/n).
              </span>
            ) : (
              <span>
                También acepta el atajo KEY/repo#n y, para revisar un solo
                commit, su URL o KEY/repo@hash.
              </span>
            )}
            {vm.mock && (
              <span style={{ color: "var(--high)" }}>
                Modo mock: cualquier URL usa el cambio de ejemplo.{" "}
                <Link to="/settings">Cambiar</Link>
              </span>
            )}
          </div>

          {vm.previousPrReview && (
            <label className="option-card on">
              <input
                type="checkbox"
                checked={vm.incremental}
                onChange={(e) => vm.setIncremental(e.target.checked)}
              />
              <span>
                <b>Analizar sólo los commits nuevos</b>
                <span className="xsmall muted">
                  Este PR ya se revisó en{" "}
                  <Link to={`/reviews/${vm.previousPrReview.id}`}>
                    {vm.previousPrReview.commitId.slice(0, 7)}
                  </Link>
                  . Se escanean sólo los archivos cambiados después y se heredan
                  los demás hallazgos con su estado; lo ya publicado no se
                  reenvía. Desmárcalo para revisar el PR completo de nuevo.
                </span>
              </span>
            </label>
          )}

          <div className="grid-3">
            <fieldset className="fieldset">
              <legend>Skills a aplicar</legend>
              {vm.availableSkills.map((s) => (
                <label key={s.skill} className="check">
                  <input
                    type="checkbox"
                    checked={vm.skills.includes(s.skill)}
                    onChange={() => vm.toggleSkill(s.skill)}
                  />
                  {s.label}
                  {s.version && (
                    <span className="xsmall muted"> v{s.version}</span>
                  )}
                </label>
              ))}
              {!vm.availableSkills.length && (
                <span className="small muted">
                  No hay skills en SKILLS_DIR. Revisa Configuración.
                </span>
              )}
            </fieldset>
            <fieldset className="fieldset">
              <legend>Qué líneas revisar</legend>
              <div
                className="segmented"
                role="radiogroup"
                aria-label="Qué líneas revisar"
              >
                <label className={vm.coverage === "changes" ? "on" : ""}>
                  <input
                    type="radio"
                    name="coverage"
                    checked={vm.coverage === "changes"}
                    onChange={() => vm.setCoverage("changes")}
                  />
                  Sólo las cambiadas
                </label>
                <label className={vm.coverage === "files" ? "on" : ""}>
                  <input
                    type="radio"
                    name="coverage"
                    checked={vm.coverage === "files"}
                    onChange={() => vm.setCoverage("files")}
                  />
                  Archivo completo
                </label>
              </div>
              <span className="xsmall muted">
                {vm.coverage === "changes"
                  ? "Hallazgos sólo en las líneas que añade o modifica el PR."
                  : "Hallazgos en todo el contenido de los archivos que toca el PR."}
              </span>
            </fieldset>
            <fieldset className="fieldset">
              <legend>Qué archivos revisar</legend>
              <label className={`option-card${vm.scope === "diff" ? " on" : ""}`}>
                <input
                  type="radio"
                  name="scope"
                  checked={vm.scope === "diff"}
                  onChange={() => vm.setScope("diff")}
                />
                <span>
                  <b>Los del PR</b>
                  <span className="xsmall muted">
                    Sólo lo que cambió en el pull request.
                  </span>
                </span>
              </label>
              <label
                className={`option-card${vm.scope === "diff+importers" ? " on" : ""}`}
              >
                <input
                  type="radio"
                  name="scope"
                  checked={vm.scope === "diff+importers"}
                  onChange={() => vm.setScope("diff+importers")}
                />
                <span>
                  <b>Los del PR y quienes los importan</b>
                  <span className="xsmall muted">
                    Detecta contratos rotos en los archivos que usan lo que
                    cambió.
                  </span>
                </span>
              </label>
            </fieldset>
          </div>
          <span className="xsmall muted">
            Se analiza un clon local del repo en el último commit del PR, con
            su <span className="mono">.scotia-audit/profile.md</span>.
          </span>
          {vm.blocker && (
            <div className="alert info" role="status">
              {vm.blocker} <Link to="/settings">Ir a Configuración</Link>
            </div>
          )}
          {vm.error && (
            <div className="alert error" role="alert">
              {vm.error}
            </div>
          )}
        </form>

        {vm.running && (
          <section
            className="card card-pad stack"
            aria-live="polite"
            aria-label="Progreso del análisis"
          >
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ fontSize: 17 }}>
                Analizando{" "}
                <span className="mono">{vm.reviewLabel(vm.running)}</span>
                {vm.running.message && (
                  <span className="muted" style={{ fontWeight: 400 }}>
                    {" "}
                    · {vm.running.message}
                  </span>
                )}
              </h2>
              <span className="pill">
                {strings.reviewStatus[vm.running.status]}
              </span>
            </div>
            <div className="progress-row">
              <div
                className="progress"
                role="progressbar"
                aria-label="Progreso total"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={vm.overallProgress}
              >
                <div
                  className={`progress-fill ${vm.running.status === "error" ? "error" : vm.running.status === "scanning" ? "running" : "done"}`}
                  style={{ width: `${vm.overallProgress}%` }}
                />
              </div>
              <b className="mono small">{vm.overallProgress}%</b>
            </div>
            {vm.running.error && (
              <div className="alert error" role="alert">
                {vm.running.error}
              </div>
            )}
            <ol className="steps">
              {vm.running.steps.map((s) => {
                const warnings = s.log.filter((l) => l.level === "warn").length;
                return (
                  <li key={s.id}>
                    <span className={`step-mark ${s.state}`} aria-hidden="true">
                      {STEP_MARK[s.state]}
                    </span>
                    <span className="step-body">
                      <span
                        className="row"
                        style={{
                          justifyContent: "space-between",
                          flexWrap: "nowrap",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            color:
                              s.state === "todo" ? "var(--muted)" : undefined,
                          }}
                        >
                          {s.label}
                        </span>
                        <span
                          className="small mono muted"
                          style={{ whiteSpace: "nowrap" }}
                        >
                          {warnings > 0 && (
                            <span className="step-warn">
                              {warnings} aviso{warnings > 1 ? "s" : ""} ·{" "}
                            </span>
                          )}
                          {s.state === "todo"
                            ? ""
                            : s.state === "skipped"
                              ? "omitida"
                              : `${s.progress}%`}
                          {s.durationMs !== null &&
                            ` · ${formatDuration(s.durationMs)}`}
                        </span>
                      </span>
                      {(s.state === "running" ||
                        s.state === "done" ||
                        s.state === "error") && (
                        <span
                          className="progress thin"
                          role="progressbar"
                          aria-label={s.label}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={s.progress}
                        >
                          <span
                            className={`progress-fill ${s.state}`}
                            style={{ width: `${s.progress}%` }}
                          />
                        </span>
                      )}
                      {s.detail && (
                        <span
                          className="small muted mono"
                          style={{ display: "block", wordBreak: "break-word" }}
                        >
                          {s.detail}
                        </span>
                      )}
                      {s.hint && (
                        <span
                          className="alert error small"
                          style={{ display: "block" }}
                        >
                          <b>Qué revisar:</b> {s.hint}
                        </span>
                      )}
                      {s.log.length > 0 && (
                        <details
                          className="step-log"
                          open={s.state === "error"}
                        >
                          <summary className="small muted">
                            Registro de la etapa ({s.log.length})
                          </summary>
                          <ul>
                            {s.log.map((l, i) => (
                              <li
                                key={`${l.at}-${i}`}
                                className={`small mono ${l.level}`}
                              >
                                <span className="muted">
                                  {formatTime(l.at)}
                                </span>{" "}
                                {LOG_MARK[l.level]}
                                {l.message}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            {vm.running.status !== "scanning" && (
              <div className="row">
                {vm.running.status !== "error" && (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => vm.openReview(vm.running!.id)}
                  >
                    Ver resumen de hallazgos ({vm.running.totalFindings})
                  </button>
                )}
                <button
                  type="button"
                  className="btn ghost"
                  onClick={vm.dismissRun}
                >
                  Cerrar
                </button>
              </div>
            )}
          </section>
        )}

        <section className="stack" aria-label="Revisiones recientes">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: 17 }}>Revisiones recientes</h2>
            {vm.recent.length > 0 && (
              <div className="row">
                <button
                  type="button"
                  className="btn danger-outline"
                  onClick={vm.deleteSelected}
                  disabled={vm.selected.size === 0 || vm.deleting}
                >
                  Eliminar seleccionadas ({vm.selected.size})
                </button>
              </div>
            )}
          </div>
          {vm.historyNotice && (
            <div
              className={`alert ${vm.historyNotice.tone}`}
              role={vm.historyNotice.tone === "error" ? "alert" : "status"}
            >
              {vm.historyNotice.text}
            </div>
          )}
          {vm.recent.length === 0 ? (
            <div className="card empty">
              Aún no hay revisiones.{" "}
              {vm.mock
                ? 'Pulsa "Analizar PR" para usar el cambio de ejemplo.'
                : "Pega arriba la URL de un pull request para empezar."}
            </div>
          ) : (
            <div className="card table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th className="col-check">
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todas las revisiones"
                        checked={vm.allSelected}
                        onChange={vm.toggleSelectAll}
                      />
                    </th>
                    <th>Revisión</th>
                    <th>Repositorio</th>
                    <th>Autor</th>
                    <th>Hallazgos</th>
                    <th>Estado</th>
                    <th>Fecha</th>
                    <th>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {vm.recent.map((r) => (
                    <tr
                      key={r.id}
                      className={`clickable${vm.selected.has(r.id) ? " selected" : ""}${vm.isLaterRun(r) ? " later-run" : ""}`}
                      onClick={() => vm.openReview(r.id)}
                    >
                      <td
                        className="col-check"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${vm.reviewLabel(r)}`}
                          checked={vm.selected.has(r.id)}
                          onChange={() => vm.toggleSelected(r.id)}
                          disabled={r.status === "scanning"}
                          title={
                            r.status === "scanning"
                              ? "En análisis: no se puede borrar todavía"
                              : undefined
                          }
                        />
                      </td>
                      <td>
                        <Link
                          to={`/reviews/${r.id}`}
                          className="mono"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {vm.reviewLabel(r)}
                        </Link>
                        {vm.runOf(r) && (
                          <span className="pill" style={{ marginLeft: 8 }}>
                            {vm.runOf(r)}
                          </span>
                        )}
                        {r.mock && (
                          <span className="pill high" style={{ marginLeft: 8 }}>
                            mock
                          </span>
                        )}
                        {r.baseline && (
                          <span
                            className="pill edited"
                            style={{ marginLeft: 8 }}
                            title={`Commits nuevos desde ${r.baseline.shortId} · ${r.baseline.inherited} hallazgos heredados`}
                          >
                            incremental
                          </span>
                        )}
                        {(r.message || r.branches) && (
                          <span
                            className="xsmall muted"
                            style={{ display: "block" }}
                          >
                            {r.message.split("\n")[0]}
                            {r.branches &&
                              ` · ${r.branches.from} → ${r.branches.to}`}
                          </span>
                        )}
                      </td>
                      <td>
                        {r.project}/{r.repo}
                      </td>
                      <td className="muted">{r.author || "—"}</td>
                      <td>
                        <b>{r.totalFindings}</b>
                      </td>
                      <td>
                        <span
                          className={`pill ${r.status === "published" ? "accepted" : r.status === "completed" ? "completed" : r.status === "error" ? "crit" : "edited"}`}
                        >
                          {strings.reviewStatus[r.status]}
                        </span>
                      </td>
                      <td className="muted">
                        {r.createdAtDate.toLocaleString("es-MX", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn ghost icon-btn"
                          aria-label={`Eliminar revisión ${vm.reviewLabel(r)}`}
                          title={
                            r.status === "scanning"
                              ? "En análisis: no se puede borrar todavía"
                              : "Eliminar revisión"
                          }
                          onClick={() => vm.deleteOne(r)}
                          disabled={r.status === "scanning" || vm.deleting}
                        >
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
};

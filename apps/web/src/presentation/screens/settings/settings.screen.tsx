import type { FormEvent } from "react";
import { AppShell } from "../../shared/components/app-shell.tsx";
import {
  SETTINGS_SECTIONS,
  useSettingsScreenViewModel,
} from "./settings.view-model.ts";

export const SettingsScreen = () => {
  const vm = useSettingsScreenViewModel();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void vm.save();
  };

  return (
    <AppShell>
      <main className="page">
        <div className="stack" style={{ gap: 6 }}>
          <h1 style={{ fontSize: 28 }}>Configuración</h1>
          <p className="muted" style={{ margin: 0 }}>
            Se guarda en <span className="mono">.env.local</span> en la raíz del
            proyecto. Los secretos nunca llegan al navegador: el servidor local
            hace de proxy hacia Bitbucket y Copilot.
          </p>
        </div>
        {vm.message && (
          <div
            className={`alert ${vm.message.kind}`}
            role="status"
            style={{ position: "sticky", top: 72, zIndex: 5 }}
          >
            {vm.message.text}
          </div>
        )}

        <div className="two-col">
          <div className="main" style={{ gap: 16 }}>
          <form className="stack" style={{ gap: 16 }} onSubmit={onSubmit}>
            {SETTINGS_SECTIONS.map((s) => (
              <fieldset
                key={s.title}
                className="card card-pad"
                style={{ margin: 0 }}
              >
                <legend style={{ fontWeight: 700, padding: "0 6px" }}>
                  {s.title}
                </legend>
                <div className="form-grid">
                  {s.fields.map((f) => (
                    <div key={f.key} className="field">
                      <label
                        htmlFor={f.key}
                        className="label mono"
                        style={{ fontSize: 12 }}
                      >
                        {f.key}
                      </label>
                      {f.options ? (
                        <select
                          id={f.key}
                          className="select"
                          value={vm.values[f.key] ?? ""}
                          disabled={
                            vm.locked.has(f.key) || (f.applyNow && vm.saving)
                          }
                          onChange={(e) =>
                            vm.setValue(f.key, e.target.value, f.applyNow)
                          }
                        >
                          {f.options.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={f.key}
                          className="input mono"
                          type={f.secret ? "password" : (f.type ?? "text")}
                          value={vm.values[f.key] ?? ""}
                          placeholder={
                            f.secret
                              ? (
                                  f.key === "PR_REVIEWER_BITBUCKET_TOKEN"
                                    ? vm.config?.hasToken
                                    : vm.config?.hasBridgeToken
                                )
                                ? "•••••••• (guardado)"
                                : "sin configurar"
                              : undefined
                          }
                          disabled={vm.locked.has(f.key)}
                          onChange={(e) => vm.setValue(f.key, e.target.value)}
                          autoComplete="off"
                        />
                      )}
                      <span className="xsmall muted">{f.help}</span>
                      {vm.locked.has(f.key) && (
                        <span
                          className="xsmall"
                          style={{ color: "var(--high)" }}
                        >
                          Fijado por una variable de la terminal; gana sobre
                          .env.local.
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </fieldset>
            ))}
            <div className={`save-bar${vm.dirty ? " dirty" : ""}`}>
              <span className="small" style={{ flex: 1 }}>
                {vm.dirty ? (
                  <>
                    <b>{vm.changedCount}</b> cambios sin guardar
                  </>
                ) : (
                  "Sin cambios pendientes"
                )}
              </span>
              <button
                type="button"
                className="btn"
                onClick={() => void vm.runTest()}
                disabled={vm.testing}
              >
                {vm.testing && <span className="spinner" />}Probar conexión
              </button>
              {vm.dirty && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={vm.discard}
                >
                  Descartar
                </button>
              )}
              <button
                type="submit"
                className="btn primary"
                disabled={!vm.dirty || vm.saving}
              >
                Guardar
              </button>
            </div>
            {vm.test && (
              <div className="card card-pad stack" role="status">
                {(["bitbucket", "bridge", "skills"] as const).map((k) => (
                  <div
                    key={k}
                    className="row small"
                    style={{ flexWrap: "nowrap", alignItems: "flex-start" }}
                  >
                    <span
                      className={`dot ${vm.test![k].ok ? "ok" : "crit"}`}
                      style={{ marginTop: 7 }}
                    />
                    <b style={{ width: 90, flex: "none" }}>
                      {k === "bridge"
                        ? "Copilot"
                        : k === "skills"
                          ? "Skills"
                          : "Bitbucket"}
                    </b>
                    <span className="muted" style={{ wordBreak: "break-word" }}>
                      {vm.test![k].message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </form>
            {vm.ruleStatRows.length > 0 && (
              <details className="card card-pad">
                <summary>
                  <b>Precisión por regla</b>{" "}
                  <span className="small muted">
                    ({vm.ruleStatRows.length} reglas con hallazgos · tus
                    decisiones en todas las revisiones)
                  </span>
                </summary>
                <p className="small muted">
                  Un descarte alto indica falsos positivos del escáner: es la
                  regla a afinar en la skill. No cuenta hallazgos heredados ni
                  descartados automáticamente.
                </p>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Regla</th>
                        <th>Aceptados</th>
                        <th>Descartados</th>
                        <th>Pendientes</th>
                        <th>% descarte</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vm.ruleStatRows.map((r) => (
                        <tr key={r.key}>
                          <td>
                            <span className="mono small">{r.ruleId}</span>
                            <span className="cell-sub xsmall muted">
                              {r.skill} · {r.ruleTitle}
                            </span>
                          </td>
                          <td>{r.accepted}</td>
                          <td>{r.discarded}</td>
                          <td>{r.pending}</td>
                          <td>
                            {r.noisy ? (
                              <span className="pill discarded">
                                {r.discardRate}
                              </span>
                            ) : (
                              r.discardRate
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
            <section className="card card-pad stack" aria-labelledby="history-title">
              <h2 id="history-title" style={{ fontSize: 16 }}>
                Historial de revisiones
              </h2>
              <p className="small muted" style={{ margin: 0 }}>
                Borra todas las revisiones y sus hallazgos de la base local. Los
                descartes recordados por repo se conservan.
              </p>
              <div>
                <button
                  type="button"
                  className="btn danger-outline"
                  onClick={() => void vm.clearHistory()}
                  disabled={vm.clearing}
                >
                  {vm.clearing && <span className="spinner" />}Borrar todo el
                  historial
                </button>
              </div>
            </section>
          </div>

          <aside className="aside" aria-label="Vista previa del archivo .env">
            <div className="card">
              <div className="file-group-head">
                <b>.env.local (vista previa)</b>
              </div>
              <pre
                className="payload mono"
                style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}
              >
                {vm.envPreview}
              </pre>
            </div>
            {vm.config && (
              <div className="card card-pad stack small">
                <b>Skills detectadas</b>
                {vm.config.skills.map((s) => (
                  <div
                    key={s.skill}
                    className="row"
                    style={{
                      justifyContent: "space-between",
                      flexWrap: "nowrap",
                    }}
                  >
                    <span className="mono muted">{s.skill}</span>
                    <span>
                      {s.found
                        ? `${s.version ? `v${s.version} · ` : ""}${s.rules} reglas`
                        : "no encontrada"}
                    </span>
                  </div>
                ))}
                {vm.config.skills.some(
                  (s) => s.translationsMissing || s.translationsStale,
                ) && (
                  <span className="muted">
                    Traducciones al español:{" "}
                    {vm.config.skills.reduce(
                      (n, s) => n + s.translationsMissing,
                      0,
                    )}{" "}
                    faltantes,{" "}
                    {vm.config.skills.reduce(
                      (n, s) => n + s.translationsStale,
                      0,
                    )}{" "}
                    desactualizadas. Regenera con{" "}
                    <span className="mono">pnpm translations prompt</span>.
                  </span>
                )}
              </div>
            )}
            <div className="card card-pad small muted">
              Si Bitbucket usa un certificado de la CA interna, exporta{" "}
              <span className="mono">NODE_EXTRA_CA_CERTS=/ruta/ca.pem</span> en
              la terminal antes de <span className="mono">pnpm dev</span>.
            </div>
          </aside>
        </div>
      </main>
    </AppShell>
  );
};

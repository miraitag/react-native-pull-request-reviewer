import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { AppShell } from "../../shared/components/app-shell.tsx";
import { ExternalIcon } from "../../shared/components/icons.tsx";
import { strings } from "../../values/strings.ts";
import { useSummaryScreenViewModel } from "./summary.view-model.ts";

interface CardLinkProps {
  children: ReactNode;
  className: string;
  label: string;
  to: string | null;
}

/** Las categorías limpias no navegan: no hay nada que revisar ahí. */
const CardLink = ({ children, className, label, to }: CardLinkProps) =>
  to ? (
    <Link to={to} className={className} aria-label={label}>
      {children}
    </Link>
  ) : (
    <div className={className} aria-label={label}>
      {children}
    </div>
  );

const TONE = {
  accent: "var(--accent-strong)",
  crit: "var(--crit)",
  default: "var(--text)",
} as const;

export const SummaryScreen = () => {
  const { id = "" } = useParams();
  const vm = useSummaryScreenViewModel(id);
  const ui = vm.ui;

  return (
    <AppShell>
      <main className="page">
        {vm.error && (
          <div className="alert error" role="alert">
            {vm.error}
          </div>
        )}
        {!ui && !vm.error && (
          <div
            className="stack"
            aria-busy="true"
            aria-label={strings.common.loading}
          >
            <div className="skeleton" style={{ height: 76 }} />
            <div className="skeleton" style={{ height: 84 }} />
            <div className="cat-grid">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="skeleton" style={{ height: 132 }} />
              ))}
            </div>
          </div>
        )}
        {ui && (
          <>
            <section
              className="card card-pad row"
              aria-label="Commit"
              style={{ gap: "12px 24px" }}
            >
              <span className="mono pill" style={{ fontSize: 14 }}>
                {ui.shortId}
              </span>
              <div style={{ flex: "1 1 360px", minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 16 }}>
                  {ui.message}
                </div>
                <dl className="facts">
                  {ui.commitFacts.map((x) => (
                    <div key={x.label}>
                      <dt>{x.label}</dt>
                      <dd>{x.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <a
                className="btn"
                href={ui.webUrl}
                target="_blank"
                rel="noreferrer"
              >
                Bitbucket <ExternalIcon />
              </a>
              <Link className="btn primary" to={`/reviews/${id}${ui.cta.path}`}>
                {ui.cta.label}
              </Link>
            </section>

            <section className="card stats" aria-label="Totales">
              {ui.kpis.map((k) => (
                <div key={k.label} className="stat">
                  <span className="small muted" style={{ fontWeight: 500 }}>
                    {k.label}
                  </span>
                  <span className="value" style={{ color: TONE[k.tone] }}>
                    {k.value}
                  </span>
                  <span className="xsmall muted">{k.sub}</span>
                </div>
              ))}
            </section>

            <div className="two-col">
              <div className="main">
                <div className="row">
                  <span className="small muted">Severidad:</span>
                  <span className="row small" style={{ gap: 6 }}>
                    <span className="dot crit" />
                    Crítica
                  </span>
                  <span className="row small" style={{ gap: 6 }}>
                    <span className="dot high" />
                    Alta
                  </span>
                  <span className="row small" style={{ gap: 6 }}>
                    <span className="dot med" />
                    Media
                  </span>
                  <span className="row small" style={{ gap: 6 }}>
                    <span className="dot low" />
                    Baja
                  </span>
                  <div className="spacer" />
                  <label className="check small">
                    <input
                      type="checkbox"
                      checked={vm.hideClean}
                      onChange={vm.toggleClean}
                    />
                    Ocultar categorías sin hallazgos
                  </label>
                </div>

                {ui.groups.map((g) => (
                  <section key={g.skill} className="stack" aria-label={g.title}>
                    <div className="row" style={{ alignItems: "baseline" }}>
                      <h2 style={{ fontSize: 19 }}>{g.title}</h2>
                      <span className="small muted">{g.subtitle}</span>
                    </div>
                    <div className="cat-grid">
                      {g.cards.map((c) => (
                        <CardLink
                          key={c.id}
                          to={
                            c.clean
                              ? null
                              : `/reviews/${id}/findings?cat=${c.id}`
                          }
                          className={`card cat-card${c.clean ? " clean" : ""}`}
                          label={`${c.label}: ${c.total} hallazgos`}
                        >
                          <div className="row" style={{ flexWrap: "nowrap" }}>
                            <span
                              style={{
                                fontWeight: 600,
                                flex: 1,
                                color: c.clean ? "var(--muted)" : undefined,
                              }}
                            >
                              {c.label}
                            </span>
                            <span
                              className="value"
                              style={{ fontSize: 22, fontWeight: 700 }}
                            >
                              {c.total}
                            </span>
                          </div>
                          <div className="sevbar">
                            {c.segments.map((s) => (
                              <span
                                key={s.severity}
                                className={strings.severityClass[s.severity]}
                                style={{ width: s.width }}
                              />
                            ))}
                          </div>
                          {c.clean ? (
                            <span
                              className="xsmall"
                              style={{ color: "var(--ok)" }}
                            >
                              Sin hallazgos
                            </span>
                          ) : (
                            <>
                              <ul className="rule-list">
                                {c.rules.map((r) => (
                                  <li key={r.ruleId} title={r.ruleId}>
                                    <span>{r.ruleTitle}</span>
                                    <span style={{ color: "var(--text)" }}>
                                      {r.count}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              <span className="xsmall muted">
                                {c.reviewed} de {c.total} revisados
                              </span>
                            </>
                          )}
                        </CardLink>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <aside className="aside" aria-label="Contexto y tokens">
                <div className="card card-pad stack">
                  <h2 style={{ fontSize: 16 }}>Contexto para Copilot</h2>
                  <div className="stack" style={{ gap: 6 }}>
                    <div
                      className="row small"
                      style={{ justifyContent: "space-between" }}
                    >
                      <span>Tokens estimados</span>
                      <span className="mono">{ui.tokenText}</span>
                    </div>
                    <div className="progress">
                      <span
                        style={{
                          width: `${ui.tokenPct}%`,
                          background: "var(--accent)",
                        }}
                      />
                    </div>
                  </div>
                  <ul
                    className="stack small"
                    style={{ listStyle: "none", margin: 0, padding: 0, gap: 8 }}
                  >
                    {ui.contextRows.map((r) => (
                      <li
                        key={r.label}
                        className="row"
                        style={{ justifyContent: "space-between" }}
                      >
                        <span className="muted">{r.label}</span>
                        <span className="mono">{r.value}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="xsmall muted" style={{ margin: 0 }}>
                    Las reglas sin hits nunca se envían. Cada lote lleva la
                    regla una sola vez y ±N líneas por candidato; las respuestas
                    se guardan en caché por fragmento.
                  </p>
                </div>
                <div className="card card-pad stack">
                  <h2 style={{ fontSize: 16 }}>Falsos positivos de la IA</h2>
                  <p className="small muted" style={{ margin: 0 }}>
                    La IA quitó {ui.falsePositives} candidatos del escáner por
                    ser falsos positivos. No cuentan en los hallazgos.
                  </p>
                  {ui.falsePositives > 0 && (
                    <Link className="small" to={`/reviews/${id}/findings?fp=1`}>
                      Ver los {ui.falsePositives} falsos positivos
                    </Link>
                  )}
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
    </AppShell>
  );
};

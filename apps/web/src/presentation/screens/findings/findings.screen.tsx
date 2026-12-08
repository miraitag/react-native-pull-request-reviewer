import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { useAppConfig } from "../../../core/config/app-config.provider.tsx";
import { AppShell } from "../../shared/components/app-shell.tsx";
import { SeverityBadge } from "../../shared/components/badges.tsx";
import { CodeView } from "../../shared/components/code-view.tsx";
import {
  ChevronLeft,
  ChevronRight,
  FileIcon,
} from "../../shared/components/icons.tsx";
import { CategoryNav } from "./components/category-nav.tsx";
import { FindingCard } from "./components/finding-card.tsx";
import { FindingList } from "./components/finding-list.tsx";
import { HandoffPanel } from "./components/handoff-panel.tsx";
import { strings } from "../../values/strings.ts";
import { useFindingsScreenViewModel } from "./findings.view-model.ts";

export const FindingsScreen = () => {
  const { id = "" } = useParams();
  const vm = useFindingsScreenViewModel(id);
  const mock = useAppConfig().config?.useMock ?? false;

  const f = vm.selected;
  const total = vm.findings.length;
  const progress = total ? (vm.reviewed / total) * 100 : 0;
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      let target: Element | null = document.querySelector(".code-line.hit");
      for (let i = 0; i < 3 && target?.previousElementSibling; i++)
        target = target.previousElementSibling;
      target ??= headerRef.current;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(id);
  }, [f?.id, vm.file, vm.codeWindow, vm.fullFile]);

  const header = (
    <>
      <span className="small muted">
        <b style={{ color: "var(--text)" }}>{vm.reviewed}</b> de {total}{" "}
        revisados
      </span>
      <div className="progress" style={{ width: 120 }}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <Link
        className={`btn${vm.reviewed === total ? " primary" : ""}`}
        to={`/reviews/${id}/publish`}
      >
        Ir a envío
      </Link>
    </>
  );

  return (
    <AppShell headerExtra={header}>
      {vm.error && (
        <div
          className="alert error"
          role="alert"
          style={{ margin: "12px 24px" }}
        >
          {vm.error}{" "}
          <button type="button" className="btn ghost" onClick={vm.clearError}>
            Cerrar
          </button>
        </div>
      )}
      {vm.loading && !total ? (
        <div
          className="workbench"
          aria-busy="true"
          aria-label="Cargando hallazgos"
        >
          <div className="wb-nav">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton" style={{ height: 30 }} />
            ))}
          </div>
          <div className="wb-main">
            <div className="skeleton" style={{ height: 28, width: "55%" }} />
            <div className="skeleton" style={{ height: 420 }} />
          </div>
        </div>
      ) : !total ? (
        <div className="page narrow">
          <div className="card empty">
            {vm.showFalsePositives
              ? "No hay falsos positivos."
              : "Este commit no tiene hallazgos."}{" "}
            <Link to={`/reviews/${id}`}>Volver al resumen</Link>
          </div>
        </div>
      ) : (
        <div className="workbench">
          <CategoryNav
            groups={vm.navGroups}
            current={vm.currentCategory}
            onSelect={vm.selectCategory}
          />

          <main className="wb-main">
            {vm.review?.aiMode === "handoff" && !vm.showFalsePositives && (
              <HandoffPanel reviewId={id} mock={mock} onImported={vm.reload} />
            )}
            {vm.showFalsePositives && (
              <div className="alert info">
                Mostrando sólo falsos positivos descartados por la IA.{" "}
                <Link to={`/reviews/${id}/findings`}>Ver hallazgos</Link>
              </div>
            )}

            {vm.lastDecision && (
              <div className="alert info row" role="status">
                <span style={{ flex: 1 }}>
                  <b>{strings.status[vm.lastDecision.status]}:</b>{" "}
                  {vm.lastDecision.title}
                </span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void vm.undoDecision()}
                >
                  Deshacer <span className="kbd">U</span>
                </button>
              </div>
            )}
            {f && (
              <>
                <div
                  className="row"
                  ref={headerRef}
                  style={{ scrollMarginTop: 16 }}
                >
                  <SeverityBadge severity={f.severity} />
                  <span className="mono small muted">{f.ruleId}</span>
                  <span className="xsmall muted">
                    · {vm.selectedLabels?.skill} ·{" "}
                    {vm.selectedLabels?.category}
                  </span>
                  <div className="spacer" />
                  <button
                    type="button"
                    className="btn icon-btn"
                    onClick={() => vm.goTo(-1)}
                    disabled={vm.index <= 0}
                    aria-label="Hallazgo anterior"
                  >
                    <ChevronLeft />
                  </button>
                  <span className="small muted mono">
                    {vm.index + 1} / {total}
                  </span>
                  <button
                    type="button"
                    className="btn icon-btn"
                    onClick={() => vm.goTo(1)}
                    disabled={vm.index >= total - 1}
                    aria-label="Hallazgo siguiente"
                  >
                    <ChevronRight />
                  </button>
                </div>
                <h1 style={{ fontSize: 21 }}>{f.ruleTitle}</h1>

                <div className="code-frame">
                  <div className="code-head">
                    <FileIcon />
                    <a
                      className="path"
                      title={`Abrir ${f.file} en Bitbucket`}
                      href={vm.fileUrl(f.file, f.line) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {f.file}
                    </a>
                    <span
                      className="muted"
                      title="La barra verde a la izquierda marca las líneas que añade o modifica el cambio; la resaltada es la del hallazgo."
                    >
                      línea {f.line}
                    </span>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={vm.toggleFullFile}
                    >
                      {vm.fullFile ? "Ver fragmento" : "Ver archivo completo"}
                    </button>
                  </div>
                  {vm.file && vm.codeWindow ? (
                    <>
                      {vm.codeWindow.from > 1 && (
                        <div className="code-gap">
                          … {vm.codeWindow.from - 1} líneas arriba
                        </div>
                      )}
                      <CodeView
                        lines={vm.file.lines}
                        addedLines={vm.file.addedLines}
                        hitLines={vm.codeWindow.hitLines}
                        from={vm.codeWindow.from}
                        to={vm.codeWindow.to}
                        afterLine={vm.codeWindow.afterLine}
                        slot={
                          <FindingCard
                            key={f.id}
                            aiMode={vm.review?.aiMode ?? "deterministic"}
                            fileLines={vm.file.lines}
                            fileUrl={vm.fileUrl}
                            onSaveSuggestion={vm.saveSuggestion}
                            onDownloadDiff={vm.downloadSuggestion}
                            onDownloadExample={vm.downloadExample}
                            busy={vm.busy}
                            draft={vm.draft}
                            editing={vm.editing}
                            finding={f}
                            tab={vm.tab}
                            onAccept={() => void vm.setStatus("accepted")}
                            onDiscard={() => void vm.setStatus("discarded")}
                            onPending={() =>
                              void vm.setStatus("pending", false)
                            }
                            onEdit={vm.startEdit}
                            onCancelEdit={vm.cancelEdit}
                            onSave={() => void vm.saveEdit()}
                            onReset={() => void vm.resetComment()}
                            onDraft={vm.setDraft}
                            onGenerate={(i) => void vm.generate(i)}
                            onTab={vm.setTab}
                          />
                        }
                      />
                      {vm.codeWindow.to < vm.file.lines.length && (
                        <div className="code-gap">
                          … {vm.file.lines.length - vm.codeWindow.to} líneas
                          abajo
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="empty">
                      <span
                        className="spinner"
                        style={{ display: "inline-block" }}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </main>

          <FindingList
            title={vm.categoryTitle}
            items={vm.listItems}
            selectedId={f?.id ?? null}
            onSelect={(fid) => {
              const x = vm.findings.find((y) => y.id === fid);
              if (x) vm.select(x);
            }}
          />
        </div>
      )}
    </AppShell>
  );
};

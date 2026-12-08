import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useDependencies } from "../../../core/di/dependencies.provider.tsx";
import { useTheme } from "../../../core/theme/theme.provider.tsx";
import { useAppConfig } from "../../../core/config/app-config.provider.tsx";
import { strings } from "../../values/strings.ts";
import { LogoIcon, MoonIcon, SunIcon } from "./icons.tsx";

interface AppShellProps {
  children: ReactNode;
  headerExtra?: ReactNode;
  /** Fuerza el badge "Enviado" sin esperar a recargar el estado. */
  published?: boolean;
}

export const AppShell = ({
  children,
  headerExtra,
  published,
}: AppShellProps) => {
  const { theme, toggleTheme } = useTheme();
  const { id } = useParams();
  const { reviewGateway } = useDependencies();
  const [loadedPublished, setLoadedPublished] = useState(false);

  useEffect(() => {
    setLoadedPublished(false);
    if (!id) return;
    let active = true;
    void reviewGateway.getSummary(id).then((r) => {
      if (active && r.ok)
        setLoadedPublished(r.value.review.status === "published");
    });
    return () => {
      active = false;
    };
  }, [id, reviewGateway]);

  const isPublished = published || loadedPublished;
  const { config } = useAppConfig();
  const mock = config?.useMock ?? false;

  const reviewLink = (suffix: string) => `/reviews/${id}${suffix}`;
  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? "active" : "";

  return (
    <>
      <header className="shell-header">
        <NavLink to="/" className="brand">
          <LogoIcon />
          <span>{strings.app.name}</span>
          <span
            className={`brand-tag${mock ? " mock" : ""}`}
            title={
              mock
                ? "USE_MOCK=true: datos de ejemplo"
                : "Conectado a Bitbucket real"
            }
          >
            {mock ? strings.app.mock : strings.app.real}
          </span>
        </NavLink>
        <nav aria-label="Principal" className="nav">
          <NavLink to="/" end className={navClass}>
            {strings.nav.newReview}
          </NavLink>
          {id ? (
            <>
              <NavLink to={reviewLink("")} end className={navClass}>
                {strings.nav.summary}
              </NavLink>
              <NavLink to={reviewLink("/findings")} className={navClass}>
                {strings.nav.findings}
              </NavLink>
              <NavLink to={reviewLink("/publish")} className={navClass}>
                {strings.nav.publish}
              </NavLink>
            </>
          ) : (
            [
              strings.nav.summary,
              strings.nav.findings,
              strings.nav.publish,
            ].map((label) => (
              <span
                key={label}
                className="disabled"
                title="Abre una revisión primero"
              >
                {label}
              </span>
            ))
          )}
          <NavLink to="/settings" className={navClass}>
            {strings.nav.settings}
          </NavLink>
        </nav>
        <div className="spacer" />
        {isPublished && (
          <span
            className="pill accepted"
            role="status"
            title="Los comentarios de esta revisión ya se enviaron a Bitbucket"
          >
            {strings.reviewStatus.published} a Bitbucket
          </span>
        )}
        {headerExtra}
        <button
          type="button"
          className="btn icon-btn"
          onClick={toggleTheme}
          aria-label={strings.nav.theme}
          title={strings.nav.theme}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>
      {children}
    </>
  );
};

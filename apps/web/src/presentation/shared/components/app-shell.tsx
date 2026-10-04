import type { ReactNode } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { useTheme } from '../../../core/theme/theme.provider.tsx';
import { useAppConfig } from '../../../core/config/app-config.provider.tsx';
import { strings } from '../../values/strings.ts';
import { LogoIcon, MoonIcon, SunIcon } from './icons.tsx';

interface AppShellProps {
  children: ReactNode;
  headerExtra?: ReactNode;
}

export const AppShell = ({ children, headerExtra }: AppShellProps) => {
  const { theme, toggleTheme } = useTheme();
  const { id } = useParams();
  const { config } = useAppConfig();
  const mock = config?.useMock ?? false;

  const reviewLink = (suffix: string) => `/reviews/${id}${suffix}`;
  const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');

  return (
    <>
      <header className="shell-header">
        <NavLink to="/" className="brand">
          <LogoIcon />
          <span>{strings.app.name}</span>
          <span className={`brand-tag${mock ? ' mock' : ''}`} title={mock ? 'USE_MOCK=true: datos de ejemplo' : 'Conectado a Bitbucket real'}>{mock ? strings.app.mock : strings.app.real}</span>
        </NavLink>
        <nav aria-label="Principal" className="nav">
          <NavLink to="/" end className={navClass}>{strings.nav.newReview}</NavLink>
          {id ? (
            <>
              <NavLink to={reviewLink('')} end className={navClass}>{strings.nav.summary}</NavLink>
              <NavLink to={reviewLink('/findings')} className={navClass}>{strings.nav.findings}</NavLink>
              <NavLink to={reviewLink('/publish')} className={navClass}>{strings.nav.publish}</NavLink>
            </>
          ) : (
            [strings.nav.summary, strings.nav.findings, strings.nav.publish].map((label) => (
              <span key={label} className="disabled" title="Abre una revisión primero">{label}</span>
            ))
          )}
          <NavLink to="/settings" className={navClass}>{strings.nav.settings}</NavLink>
        </nav>
        <div className="spacer" />
        {headerExtra}
        <button type="button" className="btn icon-btn" onClick={toggleTheme} aria-label={strings.nav.theme} title={strings.nav.theme}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>
      {children}
    </>
  );
};

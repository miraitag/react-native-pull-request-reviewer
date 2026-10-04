/**
 * Configuración del servidor compartida por toda la app. Una sola fuente de
 * verdad: cuando Configuración guarda, el header, "Nueva revisión" y el resto
 * de pantallas ven el cambio al instante sin recargar.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDependencies } from '../di/dependencies.provider.tsx';
import type { Result } from '../result.ts';
import type { ConfigDomainModel } from '../../domain/model/review.domain-model.ts';

interface AppConfigContextValue {
  config: ConfigDomainModel | null;
  error: string | null;
  refresh: () => Promise<void>;
  update: (values: Record<string, string>) => Promise<Result<ConfigDomainModel>>;
}

const AppConfigContext = createContext<AppConfigContextValue | null>(null);

interface AppConfigProviderProps {
  children: ReactNode;
}

export const AppConfigProvider = ({ children }: AppConfigProviderProps) => {
  const { configGateway } = useDependencies();
  const [config, setConfig] = useState<ConfigDomainModel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const r = await configGateway.get();
    if (r.ok) { setConfig(r.value); setError(null); } else setError(r.error.message);
  }, [configGateway]);

  const update = useCallback(async (values: Record<string, string>) => {
    const r = await configGateway.update(values);
    if (r.ok) { setConfig(r.value); setError(null); }
    return r;
  }, [configGateway]);

  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo(() => ({ config, error, refresh, update }), [config, error, refresh, update]);
  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
};

export function useAppConfig(): AppConfigContextValue {
  const ctx = useContext(AppConfigContext);
  if (!ctx) throw new Error('useAppConfig fuera de AppConfigProvider');
  return ctx;
}

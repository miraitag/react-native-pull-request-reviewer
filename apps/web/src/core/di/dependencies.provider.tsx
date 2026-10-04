/**
 * Inyección de dependencias: las pantallas piden gateways por contexto y no
 * conocen fetch. Para pruebas basta con pasar implementaciones falsas.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { HttpClient } from '../http/http-client.ts';
import type { ConfigGateway, ReviewGateway } from '../../domain/gateway/review.gateway.ts';
import { ConfigGatewayImpl, ReviewGatewayImpl } from '../../data/gateway/review.gateway-impl.ts';

interface Dependencies {
  configGateway: ConfigGateway;
  reviewGateway: ReviewGateway;
}

const DependenciesContext = createContext<Dependencies | null>(null);

interface DependenciesProviderProps {
  children: ReactNode;
  overrides?: Partial<Dependencies>;
}

export const DependenciesProvider = ({ children, overrides }: DependenciesProviderProps) => {
  const value = useMemo<Dependencies>(() => {
    const http = new HttpClient('/api');
    return { configGateway: new ConfigGatewayImpl(http), reviewGateway: new ReviewGatewayImpl(http), ...overrides };
  }, [overrides]);
  return <DependenciesContext.Provider value={value}>{children}</DependenciesContext.Provider>;
};

export function useDependencies(): Dependencies {
  const ctx = useContext(DependenciesContext);
  if (!ctx) throw new Error('useDependencies fuera de DependenciesProvider');
  return ctx;
}

import type { FindingStatus, Severity, Verdict } from "@rnr/shared";

export const strings = {
  app: { name: "Revisor RN", mock: "mock", real: "real" },
  nav: {
    findings: "Hallazgos",
    newReview: "Nueva revisión",
    publish: "Envío",
    settings: "Configuración",
    summary: "Resumen",
    theme: "Cambiar tema claro u oscuro",
  },
  status: {
    accepted: "Aceptado",
    discarded: "Descartado",
    edited: "Editado",
    pending: "Pendiente",
  } satisfies Record<FindingStatus, string>,
  verdict: {
    confirmed: "Confirmado",
    false_positive: "Falso positivo",
    unverified: "Sin confirmar",
  } satisfies Record<Verdict, string>,
  severityClass: {
    CRITICAL: "crit",
    HIGH: "high",
    LOW: "low",
    MEDIUM: "med",
  } satisfies Record<Severity, string>,
  aiSource: {
    bridge: "Copilot (puente)",
    cache: "Copilot (caché)",
    deterministic: "Regla (sin IA)",
    fixture: "IA simulada",
    handoff: "Copilot Chat",
  },
  reviewStatus: {
    awaiting_ai: "Esperando Copilot",
    completed: "Finalizado sin hallazgos",
    error: "Error",
    published: "Enviado",
    ready: "En revisión",
    scanning: "Analizando",
  },
  common: {
    cancel: "Cancelar",
    copy: "Copiar",
    copied: "Copiado",
    loading: "Cargando…",
    retry: "Reintentar",
    save: "Guardar",
  },
} as const;

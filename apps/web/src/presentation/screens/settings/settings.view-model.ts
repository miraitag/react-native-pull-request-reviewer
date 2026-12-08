import { useCallback, useEffect, useMemo, useState } from "react";
import { useDependencies } from "../../../core/di/dependencies.provider.tsx";
import { useAppConfig } from "../../../core/config/app-config.provider.tsx";
import type {
  ConfigDomainModel,
  ConnectionTestDomainModel,
  RuleStatDomainModel,
} from "../../../domain/model/review.domain-model.ts";

export interface SettingsField {
  /** Se aplica en cuanto cambia (interruptores de modo), sin pulsar Guardar. */
  applyNow?: boolean;
  help: string;
  key: string;
  options?: string[];
  secret?: boolean;
  type?: "text" | "number" | "url";
}

export const SETTINGS_SECTIONS: { fields: SettingsField[]; title: string }[] = [
  {
    title: "Modo",
    fields: [
      {
        applyNow: true,
        help: "true = commit de ejemplo, sin red · se aplica al instante",
        key: "USE_MOCK",
        options: ["false", "true"],
      },
    ],
  },
  {
    title: "Bitbucket",
    fields: [
      {
        help: "Host de Bitbucket Data Center (sin /rest/api)",
        key: "BITBUCKET_BASE_URL",
        type: "url",
      },
      {
        help: "HTTP access token (Bearer). Vacío = no cambiar",
        key: "PR_REVIEWER_BITBUCKET_TOKEN",
        secret: true,
      },
      {
        help: "Dónde publicar",
        key: "BITBUCKET_COMMENT_TARGET",
        options: ["auto", "commit", "pull-request"],
      },
      {
        help: "suggestion sólo funciona en PR",
        key: "BITBUCKET_SUGGESTION_FORMAT",
        options: ["auto", "suggestion", "diff"],
      },
    ],
  },
  {
    title: "Skills y contexto",
    fields: [
      { help: "Carpeta con skills/ y agents/", key: "SKILLS_DIR" },
      { help: "Clones locales en caché", key: "WORKSPACE_DIR" },
      {
        help: "Líneas alrededor de cada hallazgo",
        key: "SNIPPET_RADIUS",
        type: "number",
      },
      {
        help: "Tope de tokens por revisión",
        key: "MAX_CONTEXT_TOKENS",
        type: "number",
      },
    ],
  },
  {
    title: "IA vía Copilot",
    fields: [
      {
        applyNow: true,
        help: "deterministic | handoff | bridge · se aplica al instante",
        key: "AI_MODE",
        options: ["deterministic", "handoff", "bridge"],
      },
      {
        help: "Extensión tools/vscode-bridge",
        key: "COPILOT_BRIDGE_URL",
        type: "url",
      },
      {
        help: "Igual a rnReviewerBridge.token en VS Code",
        key: "COPILOT_BRIDGE_TOKEN",
        secret: true,
      },
      { help: "Paquetes para Copilot Chat", key: "HANDOFF_DIR" },
    ],
  },
];

function toValues(c: ConfigDomainModel): Record<string, string> {
  return {
    AI_MODE: c.aiMode,
    BITBUCKET_BASE_URL: c.bitbucketBaseUrl,
    BITBUCKET_COMMENT_TARGET: c.commentTarget,
    BITBUCKET_SUGGESTION_FORMAT: c.suggestionFormat,
    PR_REVIEWER_BITBUCKET_TOKEN: "",
    COPILOT_BRIDGE_TOKEN: "",
    COPILOT_BRIDGE_URL: c.bridgeUrl,
    HANDOFF_DIR: c.handoffDir,
    MAX_CONTEXT_TOKENS: String(c.maxContextTokens),
    SKILLS_DIR: c.skillsDir,
    SNIPPET_RADIUS: String(c.snippetRadius),
    USE_MOCK: String(c.useMock),
    WORKSPACE_DIR: c.workspaceDir,
  };
}

export const useSettingsScreenViewModel = () => {
  const { configGateway, reviewGateway } = useDependencies();
  const { config, update } = useAppConfig();
  const [ruleStats, setRuleStats] = useState<RuleStatDomainModel[] | null>(
    null,
  );
  useEffect(() => {
    void reviewGateway.ruleStats().then((r) => r.ok && setRuleStats(r.value));
  }, [reviewGateway]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<ConnectionTestDomainModel | null>(null);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  // Al llegar (o cambiar) la config del servidor se refresca el formulario,
  // conservando lo que la persona está editando y aún no guarda.
  const [pending, setPending] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!config) return;
    const keep = pending ?? new Set<string>();
    setValues((cur) => ({
      ...toValues(config),
      ...Object.fromEntries(
        [...changed].filter((k) => !keep.has(k)).map((k) => [k, cur[k] ?? ""]),
      ),
    }));
    setChanged((c) => new Set([...c].filter((k) => !keep.has(k))));
    setPending(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const locked = useMemo(() => new Set(config?.shellOverrides ?? []), [config]);
  const dirty = changed.size > 0;

  // Aviso al cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  const persist = useCallback(
    async (payload: Record<string, string>, okText: string) => {
      setSaving(true);
      const r = await update(payload);
      setSaving(false);
      if (!r.ok) {
        setMessage({ kind: "error", text: r.error.message });
        return false;
      }
      const ignored = Object.keys(payload).filter((k) =>
        r.value.shellOverrides.includes(k),
      );
      setMessage(
        ignored.length
          ? {
              kind: "error",
              text: `Guardado en .env.local, pero ${ignored.join(", ")} está fijado por una variable de la terminal y gana. Quítalo (unset ${ignored.join(" ")}) y reinicia pnpm dev.`,
            }
          : { kind: "ok", text: okText },
      );
      setTest(null);
      return true;
    },
    [update],
  );

  const setValue = useCallback(
    (key: string, value: string, applyNow = false) => {
      setValues((v) => ({ ...v, [key]: value }));
      if (applyNow) {
        void persist(
          { [key]: value },
          `${key}=${value} aplicado. ${key === "USE_MOCK" ? (value === "true" ? "Ahora se usa el commit de ejemplo." : "Ahora se usa Bitbucket real.") : ""}`,
        );
        return;
      }
      setChanged((s) => new Set(s).add(key));
    },
    [persist],
  );

  const save = useCallback(async () => {
    const payload = Object.fromEntries(
      [...changed].map((k) => [k, values[k] ?? ""]),
    );
    setPending(new Set(changed));
    await persist(payload, "Guardado en .env.local y aplicado sin reiniciar.");
  }, [changed, persist, values]);

  const discard = useCallback(() => {
    if (config) setValues(toValues(config));
    setChanged(new Set());
  }, [config]);

  const runTest = useCallback(async () => {
    setTesting(true);
    const r = await configGateway.test();
    setTesting(false);
    if (r.ok) setTest(r.value);
    else setMessage({ kind: "error", text: r.error.message });
  }, [configGateway]);

  const envPreview = SETTINGS_SECTIONS.map(
    (s) =>
      `# ${s.title}\n${s.fields.map((f) => `${f.key}=${f.secret ? (f.key === "PR_REVIEWER_BITBUCKET_TOKEN" ? (config?.hasToken ? "<guardado>" : "") : config?.hasBridgeToken ? "<guardado>" : "") : (values[f.key] ?? "")}`).join("\n")}`,
  ).join("\n\n");

  const [clearing, setClearing] = useState(false);
  const clearHistory = useCallback(async () => {
    if (
      !window.confirm(
        "¿Borrar TODO el historial de revisiones y sus hallazgos? Las que se estén analizando se conservan. No se puede deshacer.",
      )
    )
      return;
    setClearing(true);
    const r = await reviewGateway.removeMany({ all: true });
    setClearing(false);
    setMessage(
      r.ok
        ? {
            kind: "ok",
            text: `${r.value.deleted} ${r.value.deleted === 1 ? "revisión eliminada" : "revisiones eliminadas"}.`,
          }
        : { kind: "error", text: `No se pudo borrar el historial: ${r.error.message}` },
    );
  }, [reviewGateway]);

  /** Filas de precisión: % de descarte sobre lo ya decidido (pendientes no cuentan). */
  const ruleStatRows = useMemo(
    () =>
      (ruleStats ?? []).map((s) => {
        const decided = s.accepted + s.discarded;
        return {
          ...s,
          discardRate: decided
            ? `${Math.round((100 * s.discarded) / decided)} %`
            : "—",
          key: `${s.skill}/${s.ruleId}`,
          noisy: decided >= 3 && s.discarded / decided >= 0.5,
        };
      }),
    [ruleStats],
  );

  return {
    changedCount: changed.size,
    clearHistory,
    clearing,
    ruleStatRows,
    config,
    dirty,
    discard,
    envPreview,
    locked,
    message,
    runTest,
    save,
    saving,
    setValue,
    test,
    testing,
    values,
  };
};

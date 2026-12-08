/**
 * Configuración tipada. Se lee de <raíz>/.env.local y <raíz>/.env (en ese
 * orden de prioridad) y las rutas relativas se resuelven contra la raíz del
 * monorepo, no contra el cwd de pnpm.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { z } from "zod";

export const ROOT_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
export const ENV_LOCAL_PATH = join(ROOT_DIR, ".env.local");
export const FIXTURES_DIR = join(ROOT_DIR, "fixtures", "mock-commit");

const bool = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const envSchema = z.object({
  AI_CONCURRENCY: z.coerce.number().int().min(1).max(6).default(2),
  AI_MODE: z
    .enum(["deterministic", "handoff", "bridge"])
    .default("deterministic"),
  BITBUCKET_ALLOW_INSECURE_TLS: bool.default("false"),
  BITBUCKET_BASE_URL: z.string().default("https://bitbucket.agile.bns"),
  BITBUCKET_COMMENT_TARGET: z
    .enum(["auto", "commit", "pull-request"])
    .default("auto"),
  BITBUCKET_SUGGESTION_FORMAT: z
    .enum(["auto", "suggestion", "diff"])
    .default("auto"),
  COPILOT_BRIDGE_TOKEN: z.string().default(""),
  COPILOT_BRIDGE_URL: z.string().default("http://127.0.0.1:4318"),
  DB_PATH: z.string().default(".data/reviewer.db"),
  HANDOFF_DIR: z.string().default(".data/handoff"),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error"])
    .default("info"),
  MAX_CONTEXT_TOKENS: z.coerce.number().int().positive().default(60000),
  PR_REVIEWER_BITBUCKET_TOKEN: z.string().default(""),
  SERVER_PORT: z.coerce.number().int().positive().default(4317),
  SKILLS_DIR: z.string().default("../skills"),
  SNIPPET_RADIUS: z.coerce.number().int().min(3).max(60).default(15),
  USE_MOCK: bool,
  WORKSPACE_DIR: z.string().default(".data/repos"),
});

export type Env = z.infer<typeof envSchema> & {
  shellOverrides: string[];
  dbPath: string;
  handoffDir: string;
  skillsDir: string;
  workspaceDir: string;
};

/** Claves que la pantalla de configuración puede escribir. */
export const EDITABLE_KEYS = Object.keys(envSchema.shape) as (keyof z.infer<
  typeof envSchema
>)[];

const abs = (p: string) =>
  isAbsolute(p)
    ? p
    : resolve(ROOT_DIR, p.replace(/^~(?=\/)/, process.env.HOME ?? "~"));

function readEnvFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of [".env", ".env.local"]) {
    const p = join(ROOT_DIR, file);
    if (existsSync(p)) Object.assign(out, parse(readFileSync(p)));
  }
  return out;
}

export function loadEnv(): Env {
  // process.env gana (permite USE_MOCK=true pnpm dev), luego .env.local, luego .env
  const fromShell = pickDefined(process.env);
  const merged = { ...readEnvFiles(), ...fromShell };
  if (merged.PR_REVIEWER_BITBUCKET_TOKEN)
    merged.PR_REVIEWER_BITBUCKET_TOKEN =
      merged.PR_REVIEWER_BITBUCKET_TOKEN.trim().replace(/^Bearer\s+/i, "");
  const parsed = envSchema.parse(merged);
  if (merged.NODE_EXTRA_CA_CERTS && !process.env.NODE_EXTRA_CA_CERTS) {
    // NODE_EXTRA_CA_CERTS sólo se lee al arrancar Node: avisamos en lugar de fallar en silencio.
    console.warn(
      '[config] NODE_EXTRA_CA_CERTS está en .env.local: expórtalo en la terminal antes de "pnpm dev" para que Node lo use.',
    );
  }
  return {
    ...parsed,
    shellOverrides: Object.keys(fromShell).filter(
      (k) => k !== "NODE_EXTRA_CA_CERTS",
    ),
    dbPath: abs(parsed.DB_PATH),
    handoffDir: abs(parsed.HANDOFF_DIR),
    skillsDir: abs(parsed.SKILLS_DIR),
    workspaceDir: abs(parsed.WORKSPACE_DIR),
  };
}

function pickDefined(env: NodeJS.ProcessEnv): Record<string, string> {
  const keys = new Set<string>([...EDITABLE_KEYS, "NODE_EXTRA_CA_CERTS"]);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env))
    if (keys.has(k) && v !== undefined && v !== "") out[k] = v;
  return out;
}

/** Actualiza .env.local conservando comentarios y claves no tocadas. */
export function writeEnvLocal(values: Record<string, string>): void {
  const allowed = new Set<string>([...EDITABLE_KEYS, "NODE_EXTRA_CA_CERTS"]);
  const lines = existsSync(ENV_LOCAL_PATH)
    ? readFileSync(ENV_LOCAL_PATH, "utf8").split(/\r?\n/)
    : [];
  const pending = new Map(
    Object.entries(values).filter(([k]) => allowed.has(k)),
  );
  const next = lines.map((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!m || !pending.has(m[1]!)) return line;
    const v = pending.get(m[1]!)!;
    pending.delete(m[1]!);
    return `${m[1]}=${quote(v)}`;
  });
  for (const [k, v] of pending) next.push(`${k}=${quote(v)}`);
  writeFileSync(ENV_LOCAL_PATH, next.join("\n").replace(/\n*$/, "\n"));
}

const quote = (v: string) => (/[\s#"']/.test(v) ? JSON.stringify(v) : v);

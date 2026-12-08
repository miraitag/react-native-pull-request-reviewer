/**
 * Clon local por repositorio en WORKSPACE_DIR/<proyecto>/<repo>. Es lo que da
 * "contexto de todo el proyecto" sin pasar el repo por la API ni por la IA:
 * el escáner corre sobre el árbol completo en el commit exacto.
 *
 * - Fetch superficial (--depth=2) del commit y su padre.
 * - El token va por variables GIT_CONFIG_* (no queda en .git/config ni en `ps`).
 * - Un candado por repo evita dos checkouts simultáneos.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { CommitDomainModel } from "../../domain/model/review.domain-model.ts";
import type {
  ProgressReporter,
  WorkspaceGateway,
} from "../../domain/gateway/ports.ts";

const run = promisify(execFile);

/** Fases de `git fetch --progress` y el tramo (0–100) del fetch que ocupa cada una. */
const FETCH_PHASES: Record<string, [number, number]> = {
  "Counting objects": [0, 5],
  "Compressing objects": [5, 10],
  "Receiving objects": [10, 85],
  "Resolving deltas": [85, 100],
};

export class GitWorkspaceGateway implements WorkspaceGateway {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly workspaceDir: string,
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  async prepare(
    commit: CommitDomainModel,
    reporter?: ProgressReporter,
  ): Promise<string> {
    const dir = this.dirFor(commit);
    return this.withLock(dir, async () => {
      if (!existsSync(join(dir, ".git"))) {
        reporter?.log("info", `Clon nuevo en ${dir}`);
        mkdirSync(dir, { recursive: true });
        await this.git(dir, ["init", "-q"]);
        await this.git(dir, [
          "remote",
          "add",
          "origin",
          this.remoteUrl(commit),
        ]);
      }
      reporter?.progress(5, "Buscando el commit en el clon local…");
      // En PR la base del diff es el merge base, que no llega con --depth=2.
      const wanted = [
        commit.commitId,
        ...(commit.kind === "pull-request" && commit.parentId
          ? [commit.parentId]
          : []),
        ...(commit.incremental ? [commit.incremental.since] : []),
      ];
      const missing: string[] = [];
      for (const sha of wanted) {
        const has = await this.git(dir, [
          "cat-file",
          "-e",
          `${sha}^{commit}`,
        ]).then(
          () => true,
          () => false,
        );
        if (!has) missing.push(sha);
      }
      if (!missing.length)
        reporter?.log(
          "info",
          "Los commits ya estaban en el clon local (sin descarga)",
        );
      else await this.fetch(dir, missing, reporter);
      reporter?.progress(90, `Checkout de ${commit.shortId}…`);
      await this.git(dir, [
        "checkout",
        "-q",
        "--force",
        "--detach",
        commit.commitId,
      ]);
      reporter?.progress(96, "Limpiando archivos sin seguimiento…");
      await this.git(dir, ["clean", "-q", "-fd", "-e", ".scotia-audit/"]);
      return dir;
    });
  }

  async readFile(commit: CommitDomainModel, path: string): Promise<string> {
    const { stdout } = await this.git(
      this.dirFor(commit),
      ["show", `${commit.commitId}:${path}`],
      20 * 1024 * 1024,
    );
    return stdout;
  }

  private async fetch(
    dir: string,
    shas: string[],
    reporter?: ProgressReporter,
  ): Promise<void> {
    // El fetch ocupa el tramo 10–88 % de la etapa.
    const onPercent = (label: string, pct: number) =>
      reporter?.progress(10 + (78 * pct) / 100, label);
    try {
      // Bitbucket permite pedir un SHA alcanzable; es lo más barato.
      reporter?.log(
        "info",
        `git fetch --depth=2 ${shas.map((s) => s.slice(0, 7)).join(" ")}`,
      );
      await this.fetchWithProgress(
        dir,
        ["--depth=2", "origin", ...shas],
        300_000,
        onPercent,
      );
    } catch (e) {
      // Respaldo: ramas recientes (por si el servidor no acepta fetch por SHA).
      reporter?.log(
        "warn",
        `Fetch por SHA rechazado (${(e as Error).message.slice(0, 160)}); se descargan las ramas recientes`,
      );
      await this.fetchWithProgress(
        dir,
        ["--depth=50", "origin", "+refs/heads/*:refs/remotes/origin/*"],
        600_000,
        onPercent,
      );
    }
  }

  /** `git fetch --progress` con lectura en vivo de stderr para reportar el %. */
  private fetchWithProgress(
    cwd: string,
    args: string[],
    timeout: number,
    onPercent: (label: string, pct: number) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(
        "git",
        ["fetch", "--progress", "--no-tags", ...args],
        { cwd, env: this.gitEnv(), timeout },
      );
      let tail = "";
      child.stderr.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        tail = (tail + text).slice(-2000);
        for (const m of text.matchAll(
          /(Counting objects|Compressing objects|Receiving objects|Resolving deltas):\s+(\d+)%/g,
        )) {
          const [from, to] = FETCH_PHASES[m[1]!]!;
          onPercent(
            `${m[1]} ${m[2]}%`,
            from + ((to - from) * Number(m[2])) / 100,
          );
        }
      });
      child.on("error", (e) =>
        reject(new Error(`git fetch falló: ${e.message}`)),
      );
      child.on("close", (code, signal) => {
        if (code === 0) return resolve();
        const why = signal
          ? `interrumpido (${signal}, timed out)`
          : this.mask(
              tail
                .split(/[\r\n]+/)
                .filter((l) => l && !/\d+%/.test(l))
                .slice(-4)
                .join(" "),
            ) || `código ${code}`;
        reject(new Error(`git fetch falló: ${why}`));
      });
    });
  }

  private remoteUrl(commit: CommitDomainModel): string {
    const host = this.baseUrl
      .replace(/\/+$/, "")
      .replace(/\/rest\/api\/1\.0.*$/, "");
    const owner = commit.project.startsWith("~")
      ? commit.project
      : commit.project.toLowerCase();
    return `${host}/scm/${owner}/${commit.repo.toLowerCase()}.git`;
  }

  private dirFor(commit: CommitDomainModel): string {
    return join(
      this.workspaceDir,
      commit.project.replace(/[^\w~-]/g, "_"),
      commit.repo.replace(/[^\w.-]/g, "_"),
    );
  }

  private gitEnv(): NodeJS.ProcessEnv {
    return {
      ...process.env,
      GIT_CONFIG_COUNT: "2",
      GIT_CONFIG_KEY_0: "http.extraHeader",
      GIT_CONFIG_KEY_1: "core.autocrlf",
      GIT_CONFIG_VALUE_0: `Authorization: Bearer ${this.token}`,
      GIT_CONFIG_VALUE_1: "false",
      GIT_TERMINAL_PROMPT: "0",
    };
  }

  private mask(text: string): string {
    return text
      .replace(/Bearer \S+/g, "Bearer ***")
      .trim()
      .slice(0, 400);
  }

  private git(
    cwd: string,
    args: string[],
    maxBuffer = 4 * 1024 * 1024,
    timeout = 120_000,
  ) {
    return run("git", args, {
      cwd,
      env: this.gitEnv(),
      maxBuffer,
      timeout,
    }).catch((e: Error & { stderr?: string }) => {
      throw new Error(
        `git ${args[0]} falló: ${this.mask(e.stderr || e.message)}`,
      );
    });
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.locks.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }
}

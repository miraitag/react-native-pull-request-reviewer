/**
 * Clon local por repositorio en WORKSPACE_DIR/<proyecto>/<repo>. Es lo que da
 * "contexto de todo el proyecto" sin pasar el repo por la API ni por la IA:
 * el escáner corre sobre el árbol completo en el commit exacto.
 *
 * - Fetch superficial (--depth=2) del commit y su padre.
 * - El token va por variables GIT_CONFIG_* (no queda en .git/config ni en `ps`).
 * - Un candado por repo evita dos checkouts simultáneos.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { CommitDomainModel } from '../../domain/model/review.domain-model.ts';
import type { WorkspaceGateway } from '../../domain/gateway/ports.ts';

const run = promisify(execFile);

export class GitWorkspaceGateway implements WorkspaceGateway {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly workspaceDir: string, private readonly baseUrl: string, private readonly token: string) {}

  async prepare(commit: CommitDomainModel): Promise<string> {
    const dir = this.dirFor(commit);
    return this.withLock(dir, async () => {
      if (!existsSync(join(dir, '.git'))) {
        mkdirSync(dir, { recursive: true });
        await this.git(dir, ['init', '-q']);
        await this.git(dir, ['remote', 'add', 'origin', this.remoteUrl(commit)]);
      }
      const has = await this.git(dir, ['cat-file', '-e', `${commit.commitId}^{commit}`]).then(() => true, () => false);
      if (!has) await this.fetch(dir, commit);
      await this.git(dir, ['checkout', '-q', '--force', '--detach', commit.commitId]);
      await this.git(dir, ['clean', '-q', '-fd', '-e', '.scotia-audit/']);
      return dir;
    });
  }

  async readFile(commit: CommitDomainModel, path: string): Promise<string> {
    const { stdout } = await this.git(this.dirFor(commit), ['show', `${commit.commitId}:${path}`], 20 * 1024 * 1024);
    return stdout;
  }

  private async fetch(dir: string, commit: CommitDomainModel): Promise<void> {
    try {
      // Bitbucket permite pedir un SHA alcanzable; es lo más barato.
      await this.git(dir, ['fetch', '-q', '--depth=2', '--no-tags', 'origin', commit.commitId], undefined, 300_000);
    } catch {
      // Respaldo: ramas recientes (por si el servidor no acepta fetch por SHA).
      await this.git(dir, ['fetch', '-q', '--depth=50', '--no-tags', 'origin', '+refs/heads/*:refs/remotes/origin/*'], undefined, 600_000);
    }
  }

  private remoteUrl(commit: CommitDomainModel): string {
    const host = this.baseUrl.replace(/\/+$/, '').replace(/\/rest\/api\/1\.0.*$/, '');
    const owner = commit.project.startsWith('~') ? commit.project : commit.project.toLowerCase();
    return `${host}/scm/${owner}/${commit.repo.toLowerCase()}.git`;
  }

  private dirFor(commit: CommitDomainModel): string {
    return join(this.workspaceDir, commit.project.replace(/[^\w~-]/g, '_'), commit.repo.replace(/[^\w.-]/g, '_'));
  }

  private git(cwd: string, args: string[], maxBuffer = 4 * 1024 * 1024, timeout = 120_000) {
    return run('git', args, {
      cwd,
      env: {
        ...process.env,
        GIT_CONFIG_COUNT: '2',
        GIT_CONFIG_KEY_0: 'http.extraHeader',
        GIT_CONFIG_KEY_1: 'core.autocrlf',
        GIT_CONFIG_VALUE_0: `Authorization: Bearer ${this.token}`,
        GIT_CONFIG_VALUE_1: 'false',
        GIT_TERMINAL_PROMPT: '0',
      },
      maxBuffer,
      timeout,
    }).catch((e: Error & { stderr?: string }) => {
      throw new Error(`git ${args[0]} falló: ${(e.stderr ?? e.message).replace(/Bearer \S+/g, 'Bearer ***').trim().slice(0, 400)}`);
    });
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.locks.set(key, next.catch(() => undefined));
    return next;
  }
}

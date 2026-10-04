/** Workspace del modo mock: el "repo" es fixtures/mock-commit/repo. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { WorkspaceGateway } from '../../domain/gateway/ports.ts';

export class FixtureWorkspaceGateway implements WorkspaceGateway {
  constructor(private readonly repoDir: string) {}

  async prepare(): Promise<string> {
    return this.repoDir;
  }

  async readFile(_commit: unknown, path: string): Promise<string> {
    if (path.includes('..')) throw new Error('Ruta inválida');
    return readFile(join(this.repoDir, path), 'utf8');
  }
}

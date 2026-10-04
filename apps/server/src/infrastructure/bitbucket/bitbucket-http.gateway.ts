/**
 * Cliente de la REST API 1.0 de Bitbucket Data Center / Server.
 * Sólo corre en el servidor local: el Bearer token nunca sale al navegador.
 */
import type { CommitDomainModel, ChangedFileDomainModel } from '../../domain/model/review.domain-model.ts';
import type { BitbucketGateway, CommitLocator, PostCommentRequest } from '../../domain/gateway/ports.ts';

interface BbCommit {
  author: { displayName?: string; name: string };
  authorTimestamp: number;
  displayId: string;
  id: string;
  message: string;
  parents: { id: string }[];
}

interface BbDiffLine { destination: number; source: number }
interface BbSegment { lines: BbDiffLine[]; type: 'ADDED' | 'REMOVED' | 'CONTEXT' }
interface BbDiff {
  destination: { toString: string } | null;
  hunks?: { segments: BbSegment[] }[];
  source: { toString: string } | null;
}

interface BbPage<T> { isLastPage: boolean; nextPageStart?: number; values: T[] }

export class BitbucketHttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export class BitbucketHttpGateway implements BitbucketGateway {
  private readonly api: string;

  constructor(private readonly baseUrl: string, private readonly token: string) {
    this.api = `${baseUrl.replace(/\/+$/, '').replace(/\/rest\/api\/1\.0.*$/, '')}/rest/api/1.0`;
  }

  async ping(): Promise<string> {
    const me = await this.request<{ version: string }>('GET', '/application-properties');
    return `Bitbucket ${me.version}`;
  }

  async getServerVersion(): Promise<string | null> {
    try {
      return (await this.request<{ version: string }>('GET', '/application-properties')).version;
    } catch {
      return null;
    }
  }

  async getCommit(ref: CommitLocator): Promise<CommitDomainModel> {
    const repoPath = this.repoPath(ref.project, ref.repo);
    const [commit, diff, pullRequestId] = await Promise.all([
      this.request<BbCommit>('GET', `${repoPath}/commits/${ref.commitId}`),
      this.request<{ diffs: BbDiff[]; truncated?: boolean }>('GET', `${repoPath}/commits/${ref.commitId}/diff?contextLines=0&withComments=false`),
      ref.pullRequestId !== null ? Promise.resolve(ref.pullRequestId) : this.findPullRequest(repoPath, ref.commitId),
    ]);
    const host = this.api.replace(/\/rest\/api\/1\.0$/, '');
    return {
      author: commit.author.displayName ?? commit.author.name,
      changes: diff.diffs.map(toChangedFile).filter((c): c is ChangedFileDomainModel => c !== null),
      commitId: commit.id,
      message: commit.message,
      parentId: commit.parents[0]?.id ?? null,
      project: ref.project,
      pullRequestId,
      repo: ref.repo,
      shortId: commit.displayId.slice(0, 7),
      timestamp: commit.authorTimestamp,
      webUrl: `${host}${this.webRepoPath(ref.project, ref.repo)}/commits/${commit.id}`,
    };
  }

  buildCommentRequest(req: PostCommentRequest): { body: unknown; url: string } {
    const repoPath = this.repoPath(req.target.project, req.target.repo);
    const path = req.target.kind === 'pull-request' && req.target.pullRequestId !== null
      ? `${repoPath}/pull-requests/${req.target.pullRequestId}/comments`
      : `${repoPath}/commits/${req.target.commitId}/comments`;
    const body: Record<string, unknown> = { text: req.text };
    if (req.anchor) body.anchor = req.anchor;
    return { body, url: `${this.api}${path}` };
  }

  async postComment(req: PostCommentRequest): Promise<{ id: number }> {
    const { body, url } = this.buildCommentRequest(req);
    return this.request<{ id: number }>('POST', url.slice(this.api.length), body);
  }

  private async findPullRequest(repoPath: string, commitId: string): Promise<number | null> {
    try {
      const page = await this.request<BbPage<{ id: number; state: string }>>('GET', `${repoPath}/commits/${commitId}/pull-requests?limit=10`);
      const open = page.values.find((p) => p.state === 'OPEN') ?? page.values[0];
      return open?.id ?? null;
    } catch {
      return null; // versiones antiguas no tienen este endpoint
    }
  }

  private repoPath(project: string, repo: string): string {
    return project.startsWith('~')
      ? `/users/${encodeURIComponent(project.slice(1))}/repos/${encodeURIComponent(repo)}`
      : `/projects/${encodeURIComponent(project)}/repos/${encodeURIComponent(repo)}`;
  }

  private webRepoPath(project: string, repo: string): string {
    return project.startsWith('~') ? `/users/${project.slice(1)}/repos/${repo}` : `/projects/${project}/repos/${repo}`;
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!this.token) throw new BitbucketHttpError(401, 'Falta BITBUCKET_TOKEN en .env.local');
    const res = await fetch(`${this.api}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Atlassian-Token': 'no-check' }),
      },
      method,
      signal: AbortSignal.timeout(30_000),
    }).catch((e: Error) => {
      const cause = (e.cause as { code?: string } | undefined)?.code;
      const hint = cause && /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(cause) ? ' (certificado interno: define NODE_EXTRA_CA_CERTS)' : ' (¿VPN activa?)';
      throw new BitbucketHttpError(0, `No se pudo conectar a Bitbucket: ${cause ?? e.message}${hint}`);
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let message = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text) as { errors?: { message: string }[] };
        message = parsed.errors?.map((e) => e.message).join('; ') ?? message;
      } catch { /* respuesta no JSON */ }
      throw new BitbucketHttpError(res.status, `Bitbucket ${res.status} en ${method} ${path}: ${message}`);
    }
    return (await res.json()) as T;
  }
}

function toChangedFile(d: BbDiff): ChangedFileDomainModel | null {
  const path = d.destination?.toString ?? d.source?.toString;
  if (!path) return null;
  const added: number[] = [];
  let additions = 0;
  let deletions = 0;
  for (const h of d.hunks ?? []) {
    for (const s of h.segments) {
      if (s.type === 'ADDED') { additions += s.lines.length; for (const l of s.lines) added.push(l.destination); }
      if (s.type === 'REMOVED') deletions += s.lines.length;
    }
  }
  const type: ChangedFileDomainModel['type'] = !d.source ? 'ADD' : !d.destination ? 'DELETE' : d.source.toString !== d.destination.toString ? 'MOVE' : 'MODIFY';
  return { additions, addedLines: added, deletions, path, type };
}

/**
 * Cliente de la REST API 1.0 de Bitbucket Data Center / Server.
 * Sólo corre en el servidor local: el Bearer token nunca sale al navegador.
 */
import http from "node:http";
import https from "node:https";
import type {
  CommitDomainModel,
  ChangedFileDomainModel,
} from "../../domain/model/review.domain-model.ts";
import type {
  BitbucketGateway,
  CommitLocator,
  PostCommentRequest,
} from "../../domain/gateway/ports.ts";

interface BbCommit {
  author: { displayName?: string; name: string };
  authorTimestamp: number;
  displayId: string;
  id: string;
  message: string;
  parents: { id: string }[];
}

interface BbDiffLine {
  destination: number;
  source: number;
}
interface BbSegment {
  lines: BbDiffLine[];
  type: "ADDED" | "REMOVED" | "CONTEXT";
}
interface BbDiff {
  destination: { toString: string } | null;
  hunks?: { segments: BbSegment[] }[];
  source: { toString: string } | null;
}

interface BbPage<T> {
  isLastPage: boolean;
  nextPageStart?: number;
  values: T[];
}

interface BbRef {
  displayId: string;
  latestCommit: string;
}

interface BbPullRequest {
  author: { user: { displayName?: string; name: string } };
  createdDate: number;
  fromRef: BbRef;
  id: number;
  title: string;
  toRef: BbRef;
  updatedDate: number;
}

interface BbDiffResponse {
  diffs: BbDiff[];
  /** Base del diff efectivo del PR (merge base con la rama destino). */
  fromHash?: string;
  toHash?: string;
  truncated?: boolean;
}

export class BitbucketHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class BitbucketHttpGateway implements BitbucketGateway {
  private readonly api: string;
  private readonly allowInsecureTls: boolean;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    allowInsecureTls = false,
  ) {
    this.api = `${baseUrl.replace(/\/+$/, "").replace(/\/rest\/api\/1\.0.*$/, "")}/rest/api/1.0`;
    this.allowInsecureTls = allowInsecureTls;
  }

  async ping(): Promise<string> {
    const me = await this.request<{ version: string }>(
      "GET",
      "/application-properties",
    );
    return `Bitbucket ${me.version}`;
  }

  async getServerVersion(): Promise<string | null> {
    try {
      return (
        await this.request<{ version: string }>(
          "GET",
          "/application-properties",
        )
      ).version;
    } catch {
      return null;
    }
  }

  async getCommit(
    ref: CommitLocator,
    since: string | null = null,
  ): Promise<CommitDomainModel> {
    if (ref.commitId === null) {
      if (ref.pullRequestId === null)
        throw new BitbucketHttpError(400, "Falta el commit o el número de PR");
      return this.getPullRequest(
        ref.project,
        ref.repo,
        ref.pullRequestId,
        since,
      );
    }
    const commitId = ref.commitId;
    const repoPath = this.repoPath(ref.project, ref.repo);
    const [commit, diff, pullRequestId] = await Promise.all([
      this.request<BbCommit>("GET", `${repoPath}/commits/${commitId}`),
      this.request<BbDiffResponse>(
        "GET",
        `${repoPath}/commits/${commitId}/diff?contextLines=0&withComments=false`,
      ),
      ref.pullRequestId !== null
        ? Promise.resolve(ref.pullRequestId)
        : this.findPullRequest(repoPath, commitId),
    ]);
    const host = this.api.replace(/\/rest\/api\/1\.0$/, "");
    return {
      author: commit.author.displayName ?? commit.author.name,
      changes: diff.diffs
        .map(toChangedFile)
        .filter((c): c is ChangedFileDomainModel => c !== null),
      commitId: commit.id,
      kind: "commit",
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

  /** PR completo: diff efectivo (merge base → último commit de la rama origen). */
  private async getPullRequest(
    project: string,
    repo: string,
    id: number,
    since: string | null,
  ): Promise<CommitDomainModel> {
    const prPath = `${this.repoPath(project, repo)}/pull-requests/${id}`;
    const [pr, diff] = await Promise.all([
      this.request<BbPullRequest>("GET", prPath),
      this.request<BbDiffResponse>(
        "GET",
        `${prPath}/diff?contextLines=0&withComments=false`,
      ),
    ]);
    const head = diff.toHash ?? pr.fromRef.latestCommit;
    const host = this.api.replace(/\/rest\/api\/1\.0$/, "");
    return {
      author: pr.author.user.displayName ?? pr.author.user.name,
      branches: { from: pr.fromRef.displayId, to: pr.toRef.displayId },
      changes: diff.diffs
        .map(toChangedFile)
        .filter((c): c is ChangedFileDomainModel => c !== null),
      commitId: head,
      incremental: since
        ? await this.incrementalDiff(project, repo, since, head)
        : null,
      kind: "pull-request",
      message: pr.title,
      parentId: diff.fromHash ?? pr.toRef.latestCommit,
      project,
      pullRequestId: pr.id,
      repo,
      shortId: head.slice(0, 7),
      timestamp: pr.updatedDate ?? pr.createdDate,
      webUrl: `${host}${this.webRepoPath(project, repo)}/pull-requests/${pr.id}/overview`,
    };
  }

  buildCommentRequest(req: PostCommentRequest): { body: unknown; url: string } {
    const repoPath = this.repoPath(req.target.project, req.target.repo);
    const path =
      req.target.kind === "pull-request" && req.target.pullRequestId !== null
        ? `${repoPath}/pull-requests/${req.target.pullRequestId}/comments`
        : `${repoPath}/commits/${req.target.commitId}/comments`;
    const body: Record<string, unknown> = { text: req.text };
    if (req.anchor) body.anchor = req.anchor;
    return { body, url: `${this.api}${path}` };
  }

  async postComment(req: PostCommentRequest): Promise<{ id: number }> {
    const { body, url } = this.buildCommentRequest(req);
    return this.request<{ id: number }>(
      "POST",
      url.slice(this.api.length),
      body,
    );
  }

  /**
   * Cambios entre el último commit revisado y el actual. null si Bitbucket no
   * puede calcularlo (p. ej. tras un rebase o force push): se revisa el PR completo.
   */
  private async incrementalDiff(
    project: string,
    repo: string,
    since: string,
    head: string,
  ): Promise<CommitDomainModel["incremental"]> {
    if (since === head) return { changes: [], since };
    try {
      const diff = await this.request<BbDiffResponse>(
        "GET",
        `${this.repoPath(project, repo)}/commits/${head}/diff?since=${encodeURIComponent(since)}&contextLines=0&withComments=false`,
      );
      return {
        changes: diff.diffs
          .map(toChangedFile)
          .filter((c): c is ChangedFileDomainModel => c !== null),
        since,
      };
    } catch {
      return null;
    }
  }

  private async findPullRequest(
    repoPath: string,
    commitId: string,
  ): Promise<number | null> {
    try {
      const page = await this.request<BbPage<{ id: number; state: string }>>(
        "GET",
        `${repoPath}/commits/${commitId}/pull-requests?limit=10`,
      );
      const open =
        page.values.find((p) => p.state === "OPEN") ?? page.values[0];
      return open?.id ?? null;
    } catch {
      return null;
    }
  }

  private repoPath(project: string, repo: string): string {
    return project.startsWith("~")
      ? `/users/${encodeURIComponent(project.slice(1))}/repos/${encodeURIComponent(repo)}`
      : `/projects/${encodeURIComponent(project)}/repos/${encodeURIComponent(repo)}`;
  }

  private webRepoPath(project: string, repo: string): string {
    return project.startsWith("~")
      ? `/users/${project.slice(1)}/repos/${repo}`
      : `/projects/${project}/repos/${repo}`;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!this.token)
      throw new BitbucketHttpError(
        401,
        "Falta PR_REVIEWER_BITBUCKET_TOKEN en .env.local",
      );

    const url = new URL(`${this.api}${path}`);
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.token}`,
    };

    const payload = body === undefined ? undefined : JSON.stringify(body);
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["X-Atlassian-Token"] = "no-check";
    }

    const client = url.protocol === "https:" ? https : http;
    const requestOptions: https.RequestOptions | http.RequestOptions = {
      headers,
      method,
      ...(this.allowInsecureTls && url.protocol === "https:"
        ? { agent: new https.Agent({ rejectUnauthorized: false }) }
        : {}),
    };

    const res = await new Promise<{ statusCode: number; body: string }>(
      (resolve, reject) => {
        const req = client.request(url, requestOptions, (r) => {
          const chunks: Buffer[] = [];
          r.on("data", (chunk) =>
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)),
          );
          r.on("end", () =>
            resolve({
              statusCode: r.statusCode ?? 0,
              body: Buffer.concat(chunks).toString("utf8"),
            }),
          );
        });

        req.on("error", (e) => {
          const code = (e as NodeJS.ErrnoException & { code?: string }).code;
          const hint =
            code && /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)
              ? " (certificado interno: define NODE_EXTRA_CA_CERTS)"
              : " (¿VPN activa?)";
          reject(
            new BitbucketHttpError(
              0,
              "No se pudo conectar a Bitbucket: " + (code ?? e.message) + hint,
            ),
          );
        });

        if (payload !== undefined) req.write(payload);
        req.end();
      },
    );

    if (res.statusCode >= 400) {
      let message = res.body.slice(0, 300);
      try {
        const parsed = JSON.parse(res.body) as {
          errors?: { message: string }[];
        };
        message = parsed.errors?.map((e) => e.message).join("; ") ?? message;
      } catch {
        // respuesta no JSON
      }
      throw new BitbucketHttpError(
        res.statusCode,
        `Bitbucket ${res.statusCode} en ${method} ${path}: ${message}`,
      );
    }

    return JSON.parse(res.body || "{}") as T;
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
      if (s.type === "ADDED") {
        additions += s.lines.length;
        for (const l of s.lines) added.push(l.destination);
      }
      if (s.type === "REMOVED") deletions += s.lines.length;
    }
  }
  const type: ChangedFileDomainModel["type"] = !d.source
    ? "ADD"
    : !d.destination
      ? "DELETE"
      : d.source.toString !== d.destination.toString
        ? "MOVE"
        : "MODIFY";
  return { additions, addedLines: added, deletions, path, type };
}

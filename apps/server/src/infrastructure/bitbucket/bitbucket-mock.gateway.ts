/**
 * Bitbucket simulado con fixtures/mock-commit/commit.json. Acepta cualquier
 * URL y siempre devuelve el commit de ejemplo; publicar no sale a la red.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CommitDomainModel } from "../../domain/model/review.domain-model.ts";
import type {
  BitbucketGateway,
  CommitLocator,
  PostCommentRequest,
} from "../../domain/gateway/ports.ts";

interface FixtureCommit {
  applicationVersion: string;
  changes: {
    added: [number, number][];
    additions: number;
    deletions: number;
    path: string;
    type: "ADD" | "MODIFY";
  }[];
  commit: {
    author: { displayName: string };
    authorTimestamp: number;
    displayId: string;
    id: string;
    message: string;
    parents: { id: string }[];
  };
  project: string;
  pullRequestId: number | null;
  repo: string;
}

export class BitbucketMockGateway implements BitbucketGateway {
  private nextId = 1000;
  private readonly fixture: FixtureCommit;

  constructor(
    fixturesDir: string,
    private readonly baseUrl: string,
  ) {
    this.fixture = JSON.parse(
      readFileSync(join(fixturesDir, "commit.json"), "utf8"),
    ) as FixtureCommit;
  }

  async ping(): Promise<string> {
    return `Mock de Bitbucket ${this.fixture.applicationVersion} (USE_MOCK=true)`;
  }

  async getServerVersion(): Promise<string | null> {
    return this.fixture.applicationVersion;
  }

  async getCommit(
    ref: CommitLocator,
    since: string | null = null,
  ): Promise<CommitDomainModel> {
    const f = this.fixture;
    await new Promise((r) => setTimeout(r, 300));
    const isPr = ref.commitId === null && ref.pullRequestId !== null;
    return {
      // El fixture tiene un solo commit: repetir la revisión = sin commits nuevos.
      incremental: isPr && since ? { changes: [], since } : null,
      author: f.commit.author.displayName,
      branches: isPr ? { from: "feature/otp-retry", to: "develop" } : null,
      changes: f.changes.map((c) => ({
        additions: c.additions,
        addedLines: c.added.flatMap(([a, b]) =>
          Array.from({ length: b - a + 1 }, (_, i) => a + i),
        ),
        deletions: c.deletions,
        path: c.path,
        type: c.type,
      })),
      commitId: f.commit.id,
      kind: isPr ? "pull-request" : "commit",
      message: f.commit.message,
      parentId: f.commit.parents[0]?.id ?? null,
      project: f.project,
      pullRequestId: isPr ? ref.pullRequestId : f.pullRequestId,
      repo: f.repo,
      shortId: f.commit.displayId.slice(0, 7),
      timestamp: f.commit.authorTimestamp,
      webUrl: isPr
        ? `${this.baseUrl}/projects/${f.project}/repos/${f.repo}/pull-requests/${ref.pullRequestId}/overview`
        : `${this.baseUrl}/projects/${f.project}/repos/${f.repo}/commits/${f.commit.id}`,
    };
  }

  buildCommentRequest(req: PostCommentRequest): { body: unknown; url: string } {
    const base = `${this.baseUrl}/rest/api/1.0/projects/${req.target.project}/repos/${req.target.repo}`;
    const url =
      req.target.kind === "pull-request"
        ? `${base}/pull-requests/${req.target.pullRequestId}/comments`
        : `${base}/commits/${req.target.commitId}/comments`;
    return {
      body: req.anchor
        ? { anchor: req.anchor, text: req.text }
        : { text: req.text },
      url,
    };
  }

  async postComment(_req: PostCommentRequest): Promise<{ id: number }> {
    await new Promise((r) => setTimeout(r, 40));
    return { id: this.nextId++ };
  }
}

/**
 * Interpreta las URL de Bitbucket Data Center / Server a revisar:
 *   /projects/KEY/repos/slug/pull-requests/12[/overview|/diff|…]   (PR completo)
 *   /projects/KEY/repos/slug/pull-requests/12/commits/<hash>       (un commit del PR)
 *   /projects/KEY/repos/slug/commits/<hash>
 *   /users/~user/repos/slug/…                                     (repos personales)
 * También acepta los atajos "KEY/slug#12" (PR) y "KEY/slug@hash" (commit).
 */
export interface CommitRef {
  /** null = se revisa el pull request completo. */
  commitId: string | null;
  host: string | null;
  project: string;
  pullRequestId: number | null;
  repo: string;
}

const HASH = "([0-9a-f]{7,40})";
const REPO = "/(?:projects/([^/]+)|users/(~?[^/]+))/repos/([^/]+)";
const COMMIT_RE = new RegExp(
  `${REPO}/(?:pull-requests/(\\d+)/)?commits/${HASH}`,
  "i",
);
const PR_RE = new RegExp(`${REPO}/pull-requests/(\\d+)(?:/|$)`, "i");
const SHORT_COMMIT_RE = new RegExp(`^([^/\\s]+)/([^@#\\s]+)@${HASH}$`, "i");
const SHORT_PR_RE = /^([^/\s]+)\/([^@#\s]+)#(\d+)$/;

/**
 * URL web de Bitbucket para ver un archivo en el commit revisado:
 * <host>/projects/KEY/repos/slug/browse/<path>?at=<commit>#<line>.
 * `webUrl` es la URL del PR o commit de la revisión. null si no es de Bitbucket.
 */
export function buildFileWebUrl(
  webUrl: string,
  commitId: string,
  path: string,
  line?: number,
): string | null {
  let url: URL;
  try {
    url = new URL(webUrl);
  } catch {
    return null;
  }
  const repoPath = url.pathname.match(
    /^(.*?\/(?:projects|users)\/[^/]+\/repos\/[^/]+)/i,
  )?.[1];
  if (!repoPath) return null;
  const file = path.split("/").map(encodeURIComponent).join("/");
  return `${url.origin}${repoPath}/browse/${file}?at=${encodeURIComponent(commitId)}${line ? `#${line}` : ""}`;
}

export function parseCommitUrl(input: string): CommitRef | null {
  const raw = input.trim();
  const shortCommit = raw.match(SHORT_COMMIT_RE);
  if (shortCommit)
    return {
      commitId: shortCommit[3]!.toLowerCase(),
      host: null,
      project: shortCommit[1]!.toUpperCase(),
      pullRequestId: null,
      repo: shortCommit[2]!,
    };
  const shortPr = raw.match(SHORT_PR_RE);
  if (shortPr)
    return {
      commitId: null,
      host: null,
      project: shortPr[1]!.toUpperCase(),
      pullRequestId: Number(shortPr[3]),
      repo: shortPr[2]!,
    };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const path = decodeURIComponent(url.pathname);
  const project = (m: RegExpMatchArray) =>
    m[1] ? m[1].toUpperCase() : `~${m[2]!.replace(/^~/, "")}`;

  const c = path.match(COMMIT_RE);
  if (c)
    return {
      commitId: c[5]!.toLowerCase(),
      host: url.origin,
      project: project(c),
      pullRequestId: c[4] ? Number(c[4]) : null,
      repo: c[3]!,
    };
  const pr = path.match(PR_RE);
  if (pr)
    return {
      commitId: null,
      host: url.origin,
      project: project(pr),
      pullRequestId: Number(pr[4]),
      repo: pr[3]!,
    };
  return null;
}

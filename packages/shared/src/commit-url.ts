/**
 * Interpreta las URL de commit de Bitbucket Data Center / Server:
 *   /projects/KEY/repos/slug/commits/<hash>
 *   /users/~user/repos/slug/commits/<hash>        (repos personales)
 *   /projects/KEY/repos/slug/pull-requests/12/commits/<hash>
 * También acepta "KEY/slug@hash" como atajo.
 */
export interface CommitRef {
  commitId: string;
  host: string | null;
  project: string;
  pullRequestId: number | null;
  repo: string;
}

const HASH = '([0-9a-f]{7,40})';
const PATH_RE = new RegExp(
  `/(?:projects/([^/]+)|users/(~?[^/]+))/repos/([^/]+)/(?:pull-requests/(\\d+)/)?commits/${HASH}`,
  'i',
);
const SHORT_RE = new RegExp(`^([^/\\s]+)/([^@\\s]+)@${HASH}$`, 'i');

export function parseCommitUrl(input: string): CommitRef | null {
  const raw = input.trim();
  const short = raw.match(SHORT_RE);
  if (short) return { commitId: short[3]!.toLowerCase(), host: null, project: short[1]!.toUpperCase(), pullRequestId: null, repo: short[2]! };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const m = decodeURIComponent(url.pathname).match(PATH_RE);
  if (!m) return null;
  const project = m[1] ? m[1].toUpperCase() : `~${m[2]!.replace(/^~/, '')}`;
  return {
    commitId: m[5]!.toLowerCase(),
    host: url.origin,
    project,
    pullRequestId: m[4] ? Number(m[4]) : null,
    repo: m[3]!,
  };
}

/**
 * Arma el contexto mínimo para la IA: fragmentos ±radio por candidato,
 * agrupados por regla, con el perfil del proyecto compactado.
 */
import { createHash } from "node:crypto";
import { posix } from "node:path";
import type {
  AiBatch,
  AiHitInput,
  RuleCatalogGateway,
} from "../domain/gateway/ports.ts";
import type { FindingDomainModel } from "../domain/model/finding.domain-model.ts";
import {
  SYSTEM_PROMPT,
  buildBatchPrompt,
  estimateTokens,
} from "./ai-prompt.ts";

export type FileReader = (path: string) => Promise<string>;

export class FileCache {
  private readonly cache = new Map<string, Promise<string[]>>();
  constructor(private readonly read: FileReader) {}

  lines(path: string): Promise<string[]> {
    let p = this.cache.get(path);
    if (!p) {
      p = this.read(path).then(
        (t) => t.split(/\r?\n/),
        () => [],
      );
      this.cache.set(path, p);
    }
    return p;
  }
}

export interface BuiltContext {
  batches: AiBatch[];
  estimatedTokens: number;
  snippets: number;
}

export async function buildContext(
  findings: FindingDomainModel[],
  files: FileCache,
  rules: RuleCatalogGateway,
  radius: number,
  profile: string | null,
  withImports = false,
  onProgress?: (done: number, total: number) => void,
): Promise<BuiltContext> {
  const importCache = new Map<string, Promise<string>>();
  const importsOf = (file: string) => {
    let p = importCache.get(file);
    if (!p) {
      p = importSignatures(file, files);
      importCache.set(file, p);
    }
    return p;
  };
  const byRule = new Map<string, FindingDomainModel[]>();
  for (const f of findings) {
    const key = `${f.skill}/${f.ruleId}`;
    const group = byRule.get(key);
    if (group) group.push(f);
    else byRule.set(key, [f]);
  }
  const batches: AiBatch[] = [];
  let snippets = 0;
  let done = 0;
  for (const group of byRule.values()) {
    onProgress?.(done++, byRule.size);
    const first = group[0]!;
    const rule = rules.getRule(first.skill, first.ruleId);
    if (!rule) continue;
    const hits: AiHitInput[] = [];
    for (const f of group) {
      const lines = await files.lines(f.file);
      if (!lines.length) continue;
      const start = Math.max(1, f.line - radius);
      const end = Math.min(lines.length, f.line + radius);
      const imports = withImports ? await importsOf(f.file) : "";
      hits.push({
        file: f.file,
        id: f.id,
        ...(imports ? { imports } : {}),
        line: f.line,
        note: f.note,
        snippet: {
          startLine: start,
          text: lines.slice(start - 1, end).join("\n"),
        },
      });
      snippets++;
    }
    if (hits.length) batches.push({ hits, profile, rule });
  }
  const estimatedTokens = batches.reduce(
    (n, b) =>
      n + estimateTokens(SYSTEM_PROMPT) + estimateTokens(buildBatchPrompt(b)),
    0,
  );
  return { batches, estimatedTokens, snippets };
}

export function cacheKey(ruleId: string, hit: AiHitInput): string {
  return createHash("sha1")
    .update(
      `${ruleId}\n${hit.line - hit.snippet.startLine}\n${hit.snippet.text}`,
    )
    .digest("hex");
}

const MAX_IMPORTS = 4;
const MAX_SIG_LINES = 10;

/** Sólo firmas exportadas (no cuerpos) de los imports relativos del archivo. */
async function importSignatures(
  file: string,
  files: FileCache,
): Promise<string> {
  const src = (await files.lines(file)).join("\n");
  const specs = [...src.matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)]
    .map((m) => m[1]!)
    .slice(0, MAX_IMPORTS);
  const out: string[] = [];
  for (const spec of specs) {
    const base = posix.normalize(posix.join(posix.dirname(file), spec));
    let lines: string[] = [];
    let resolved = base;
    for (const cand of [
      `${base}.ts`,
      `${base}.tsx`,
      `${base}/index.ts`,
      base,
    ]) {
      lines = await files.lines(cand);
      if (lines.length) {
        resolved = cand;
        break;
      }
    }
    if (!lines.length) continue;
    const sig: string[] = [];
    for (let i = 0; i < lines.length && sig.length < MAX_SIG_LINES; i++) {
      const l = lines[i]!;
      if (
        !/^export\s+(default\s+)?(interface|type|const|function|class|enum|namespace|abstract)/.test(
          l,
        )
      )
        continue;
      sig.push(l.replace(/\s*\{\s*$/, " { … }").replace(/=>.*$/, "=> …"));
    }
    if (sig.length) out.push(`// ${resolved}\n${sig.join("\n")}`);
  }
  return out.join("\n");
}

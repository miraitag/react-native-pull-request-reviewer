/**
 * Flujo principal: URL → commit → clon → escáner → contexto → IA → SQLite.
 * Responde de inmediato con la revisión en estado "scanning"; la web hace
 * polling de los pasos mientras corre en segundo plano.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  CATEGORIES,
  findCategoryByScannerName,
  parseCommitUrl,
  type CreateReviewRequest,
  type ReviewStepDto,
  type SkillId,
} from '@rnr/shared';
import type { CommitDomainModel, ReviewDomainModel } from '../domain/model/review.domain-model.ts';
import { initialSteps } from '../domain/model/review.domain-model.ts';
import type { FindingDomainModel, ScanHitDomainModel } from '../domain/model/finding.domain-model.ts';
import type { AppDeps } from './deps.ts';
import { AiEnrichmentService } from './ai-enrichment.service.ts';
import { FileCache, buildContext } from './context-builder.ts';
import { compactProfile } from './ai-prompt.ts';
import { writeHandoffPacket } from './handoff.use-case.ts';

export class InvalidCommitUrlError extends Error {}

export class CreateReviewUseCase {
  constructor(private readonly deps: AppDeps) {}

  execute(req: CreateReviewRequest): ReviewDomainModel {
    const ref = this.deps.settings.useMock
      ? parseCommitUrl(req.commitUrl) ?? { commitId: 'a3f9c21', host: null, project: 'MOVMX', pullRequestId: null, repo: 'user-recovery' }
      : parseCommitUrl(req.commitUrl);
    if (!ref) throw new InvalidCommitUrlError('La URL no parece un commit de Bitbucket (…/projects/KEY/repos/repo/commits/<hash>).');

    const review: ReviewDomainModel = {
      aiMode: this.deps.settings.aiMode,
      commit: { author: '', changes: [], commitId: ref.commitId, message: '', parentId: null, project: ref.project, pullRequestId: ref.pullRequestId, repo: ref.repo, shortId: ref.commitId.slice(0, 7), timestamp: Date.now(), webUrl: req.commitUrl },
      context: { estimatedTokens: 0, falsePositives: 0, rulesLoaded: 0, rulesTotal: this.deps.rules.skills().reduce((n, s) => n + s.rules, 0), snippets: 0 },
      createdAt: new Date().toISOString(),
      error: null,
      id: `${ref.commitId.slice(0, 7)}-${randomBytes(3).toString('hex')}`,
      scope: req.scope,
      mock: this.deps.settings.useMock,
      serverVersion: null,
      skills: req.skills,
      status: 'scanning',
      steps: initialSteps(),
    };
    this.deps.repo.saveReview(review);
    void this.run(review, ref).catch((e: Error) => {
      const running = review.steps.find((s) => s.state === 'running');
      if (running) { running.state = 'error'; running.detail = e.message; }
      review.status = 'error';
      review.error = e.message;
      this.deps.repo.saveReview(review);
    });
    return review;
  }

  private async run(review: ReviewDomainModel, ref: { commitId: string; project: string; pullRequestId: number | null; repo: string }): Promise<void> {
    const { bitbucket, repo, rules, scanner, settings, workspace } = this.deps;
    const step = (id: ReviewStepDto['id'], state: ReviewStepDto['state'], detail = '') => {
      const s = review.steps.find((x) => x.id === id)!;
      s.state = state;
      s.detail = detail;
      repo.saveReview(review);
    };

    step('resolve', 'running');
    const [commit, serverVersion] = await Promise.all([bitbucket.getCommit(ref), bitbucket.getServerVersion()]);
    review.commit = commit;
    review.serverVersion = serverVersion;
    const adds = commit.changes.reduce((n, c) => n + c.additions, 0);
    const dels = commit.changes.reduce((n, c) => n + c.deletions, 0);
    step('resolve', 'done', `${commit.changes.length} archivos · +${adds} −${dels}`);

    step('sync', 'running');
    const t0 = Date.now();
    const root = await workspace.prepare(commit);
    step('sync', 'done', settings.useMock ? 'fixtures/mock-commit/repo' : `clon en caché · ${((Date.now() - t0) / 1000).toFixed(1)} s`);

    step('scan', 'running');
    const base = settings.useMock ? null : commit.parentId;
    const hits = (await Promise.all(review.skills.map((skill) => scanner.scan({ base, root, skill })))).flat();
    const inCommit = filterToCommit(hits, commit);
    step('scan', 'done', `${inCommit.length} candidatos · 0 tokens`);

    step('context', 'running');
    const findings = toFindings(review.id, inCommit, commit, rules);
    const files = new FileCache((p) => workspace.readFile(commit, p));
    const profilePath = join(root, '.scotia-audit', 'profile.md');
    const profile = compactProfile(existsSync(profilePath) ? readFileSync(profilePath, 'utf8') : null);
    const ctx = await buildContext(findings, files, rules, settings.snippetRadius, profile, review.scope === 'diff+importers');
    review.context = { ...review.context, estimatedTokens: ctx.estimatedTokens, rulesLoaded: ctx.batches.length, snippets: ctx.snippets };
    const overBudget = ctx.estimatedTokens > settings.maxContextTokens;
    step('context', 'done', `${ctx.batches.length} de ${review.context.rulesTotal} reglas · ≈${(ctx.estimatedTokens / 1000).toFixed(1)}k tokens${overBudget ? ' · excede MAX_CONTEXT_TOKENS' : ''}`);

    step('ai', 'running');
    if (settings.aiMode === 'deterministic') {
      step('ai', 'skipped', 'AI_MODE=deterministic: sugerencias desde los ejemplos de cada regla');
    } else if (settings.aiMode === 'handoff') {
      const file = await writeHandoffPacket(settings.handoffDir, review, ctx.batches);
      review.status = 'awaiting_ai';
      step('ai', 'done', `Paquete listo para Copilot Chat: ${file}`);
    } else if (overBudget) {
      step('ai', 'error', 'Se omitió la IA: el contexto excede MAX_CONTEXT_TOKENS. Ajusta el valor o revisa por categoría.');
    } else if (!this.deps.ai) {
      step('ai', 'error', 'Puente de Copilot no configurado');
    } else {
      const byId = new Map(findings.map((f) => [f.id, f]));
      const out = await new AiEnrichmentService(this.deps.aiCache, settings.aiConcurrency).enrich(this.deps.ai, ctx.batches, byId, files);
      step('ai', out.errors.length ? 'error' : 'done', `${out.applied} vía ${this.deps.ai.source === 'fixture' ? 'IA simulada' : 'Copilot'} · ${out.cached} desde caché${out.errors.length ? ` · ${out.errors.length} lotes con error: ${out.errors[0]}` : ''}`);
    }

    step('save', 'running');
    review.context.falsePositives = findings.filter((f) => f.verdict === 'false_positive').length;
    repo.replaceFindings(review.id, findings);
    if (review.status === 'scanning') review.status = 'ready';
    step('save', 'done', `${findings.length - review.context.falsePositives} hallazgos`);
  }
}

/** Sólo candidatos en archivos que el commit tocó (las reglas de repo completo se ignoran aquí). */
function filterToCommit(hits: ScanHitDomainModel[], commit: CommitDomainModel): ScanHitDomainModel[] {
  const paths = new Set(commit.changes.filter((c) => c.type !== 'DELETE').map((c) => c.path));
  const seen = new Set<string>();
  return hits.filter((h) => {
    if (!paths.has(h.file)) return false;
    const key = `${h.ruleId}|${h.file}|${h.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function toFindings(reviewId: string, hits: ScanHitDomainModel[], commit: CommitDomainModel, rules: AppDeps['rules']): FindingDomainModel[] {
  const added = new Map(commit.changes.map((c) => [c.path, new Set(c.addedLines)]));
  return hits.map((h, i) => {
    const rule = rules.getRule(h.skill, h.ruleId);
    const category = findCategoryByScannerName(h.skill, h.categoryName) ?? fallbackCategory(h.skill);
    const note = h.note ? capitalize(h.note) : '';
    return {
      aiSource: 'deterministic',
      categoryId: category.id,
      customComment: null,
      example: rule?.correctExample ?? null,
      explanation: [note && `${note}.`, rule?.summary].filter(Boolean).join(' ').slice(0, 700) || `Incumple ${h.ruleId}.`,
      file: h.file,
      heuristic: h.heuristic,
      id: `${reviewId}-f${i + 1}`,
      inDiff: added.get(h.file)?.has(h.line) ?? false,
      line: h.line,
      note: h.note,
      publishedCommentId: null,
      reviewId,
      ruleId: h.ruleId,
      ruleTitle: rule?.title ?? h.ruleId,
      severity: h.impact,
      skill: h.skill,
      status: 'pending',
      suggestion: null,
      text: h.text,
      verdict: h.heuristic ? 'unverified' : 'confirmed',
    } satisfies FindingDomainModel;
  });
}

function fallbackCategory(skill: SkillId) {
  return CATEGORIES.find((c) => c.skill === skill && (c.id === 'structure' || c.id === 'conv'))!;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

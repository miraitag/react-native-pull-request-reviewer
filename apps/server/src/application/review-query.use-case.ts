/** Lecturas y edición de hallazgos (estado, comentario personalizado). */
import {
  CATEGORIES,
  buildCommentMarkdown,
  type CategoryStatDto,
  type FileContentDto,
  type FindingDto,
  type ReviewDto,
  type ReviewSummaryDto,
  type Severity,
  type UpdateFindingRequest,
} from '@rnr/shared';
import type { FindingDomainModel } from '../domain/model/finding.domain-model.ts';
import type { ReviewDomainModel } from '../domain/model/review.domain-model.ts';
import type { AppDeps } from './deps.ts';
import { NotFoundError } from './handoff.use-case.ts';

export function resolveTarget(review: ReviewDomainModel, configured: AppDeps['settings']['commentTarget']): 'commit' | 'pull-request' {
  if (configured === 'commit') return 'commit';
  if (configured === 'pull-request') return review.commit.pullRequestId !== null ? 'pull-request' : 'commit';
  return review.commit.pullRequestId !== null ? 'pull-request' : 'commit';
}

export function resolveFormat(target: 'commit' | 'pull-request', configured: AppDeps['settings']['suggestionFormat']): 'suggestion' | 'diff' {
  if (configured !== 'auto') return configured;
  // ```suggestion sólo tiene botón "Aplicar" en comentarios de PR.
  return target === 'pull-request' ? 'suggestion' : 'diff';
}

export function generatedComment(f: FindingDomainModel, format: 'suggestion' | 'diff'): string {
  return buildCommentMarkdown({ example: f.example, explanation: f.explanation, file: f.file, inDiff: f.inDiff, line: f.line, ruleId: f.ruleId, ruleTitle: f.ruleTitle, severity: f.severity, suggestion: f.suggestion }, format);
}

export class ReviewQueryUseCase {
  constructor(private readonly deps: AppDeps) {}

  list(limit = 30): ReviewDto[] {
    return this.deps.repo.listReviews(limit).map((r) => this.toReviewDto(r));
  }

  summary(id: string): ReviewSummaryDto {
    const review = this.mustReview(id);
    const findings = this.deps.repo.listFindings(id).filter((f) => f.verdict !== 'false_positive');
    const categories: CategoryStatDto[] = CATEGORIES.filter((c) => review.skills.includes(c.skill)).map((c) => {
      const items = findings.filter((f) => f.categoryId === c.id);
      const bySeverity: Record<Severity, number> = { CRITICAL: 0, HIGH: 0, LOW: 0, MEDIUM: 0 };
      const rules = new Map<string, { count: number; ruleId: string; severity: Severity }>();
      for (const f of items) {
        bySeverity[f.severity]++;
        const r = rules.get(f.ruleId) ?? { count: 0, ruleId: f.ruleId, severity: f.severity };
        r.count++;
        rules.set(f.ruleId, r);
      }
      return { bySeverity, categoryId: c.id, reviewed: items.filter((f) => f.status !== 'pending').length, rules: [...rules.values()], total: items.length };
    });
    return { categories, context: { ...review.context, maxTokens: this.deps.settings.maxContextTokens }, review: this.toReviewDto(review) };
  }

  findings(id: string, includeFalsePositives: boolean): FindingDto[] {
    const review = this.mustReview(id);
    const format = resolveFormat(resolveTarget(review, this.deps.settings.commentTarget), this.deps.settings.suggestionFormat);
    return this.deps.repo.listFindings(id)
      .filter((f) => includeFalsePositives || f.verdict !== 'false_positive')
      .map((f) => toFindingDto(f, format));
  }

  async file(id: string, path: string): Promise<FileContentDto> {
    const review = this.mustReview(id);
    const change = review.commit.changes.find((c) => c.path === path);
    if (!change) throw new NotFoundError('El archivo no pertenece al commit');
    return { addedLines: change.addedLines, content: await this.deps.workspace.readFile(review.commit, path), path };
  }

  updateFinding(findingId: string, req: UpdateFindingRequest): FindingDto {
    const f = this.deps.repo.getFinding(findingId);
    if (!f) throw new NotFoundError(`Hallazgo ${findingId} no encontrado`);
    const review = this.mustReview(f.reviewId);
    const format = resolveFormat(resolveTarget(review, this.deps.settings.commentTarget), this.deps.settings.suggestionFormat);
    if (req.commentMarkdown !== undefined) {
      const generated = generatedComment(f, format);
      // Vacío o igual al generado = volver al comentario automático.
      f.customComment = !req.commentMarkdown.trim() || req.commentMarkdown.trim() === generated.trim() ? null : req.commentMarkdown;
      if (f.customComment && !req.status) f.status = 'edited';
    }
    if (req.status) f.status = req.status;
    if (f.status === 'edited' && !f.customComment) f.status = 'accepted';
    this.deps.repo.saveFinding(f);
    return toFindingDto(f, format);
  }

  delete(id: string): void {
    this.deps.repo.deleteReview(id);
  }

  toReviewDto(r: ReviewDomainModel): ReviewDto {
    const c = r.commit;
    const findings = this.deps.repo.listFindings(r.id);
    const target = resolveTarget(r, this.deps.settings.commentTarget);
    return {
      additions: c.changes.reduce((n, x) => n + x.additions, 0),
      aiMode: r.aiMode,
      author: c.author,
      commitId: c.commitId,
      createdAt: r.createdAt,
      deletions: c.changes.reduce((n, x) => n + x.deletions, 0),
      error: r.error,
      filesChanged: c.changes.length,
      id: r.id,
      message: c.message,
      project: c.project,
      pullRequestId: c.pullRequestId,
      repo: c.repo,
      scope: r.scope,
      shortId: c.shortId,
      status: r.status,
      steps: r.steps,
      suggestionFormat: resolveFormat(target, this.deps.settings.suggestionFormat),
      totalFindings: findings.filter((f) => f.verdict !== 'false_positive').length,
      mock: r.mock ?? false,
      webUrl: c.webUrl,
    };
  }

  private mustReview(id: string): ReviewDomainModel {
    const r = this.deps.repo.getReview(id);
    if (!r) throw new NotFoundError(`Revisión ${id} no encontrada`);
    return r;
  }
}

export function toFindingDto(f: FindingDomainModel, format: 'suggestion' | 'diff'): FindingDto {
  return {
    aiSource: f.aiSource,
    categoryId: f.categoryId,
    commentMarkdown: f.customComment ?? generatedComment(f, format),
    edited: f.customComment !== null,
    example: f.example,
    explanation: f.explanation,
    file: f.file,
    heuristic: f.heuristic,
    id: f.id,
    inDiff: f.inDiff,
    line: f.line,
    note: f.note,
    reviewId: f.reviewId,
    ruleId: f.ruleId,
    ruleTitle: f.ruleTitle,
    severity: f.severity,
    skill: f.skill,
    status: f.status,
    suggestion: f.suggestion,
    text: f.text,
    verdict: f.verdict,
  };
}

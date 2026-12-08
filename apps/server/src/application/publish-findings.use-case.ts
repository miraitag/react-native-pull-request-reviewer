/**
 * Publica en Bitbucket sólo lo que la persona aprobó (aceptado o editado).
 * - Línea dentro del diff → comentario en línea (ADDED).
 * - Línea fuera del diff → comentario en línea (CONTEXT); si Bitbucket lo rechaza, de archivo.
 * - Revisión de PR completo: se ancla al diff efectivo del PR (el que muestra Bitbucket).
 * - Revisión de un commit publicada en su PR: se ancla al diff del commit (diffType COMMIT).
 */
import {
  buildSummaryMarkdown,
  categoriesFor,
  type SkillDescriptor,
  type PublishRequest,
  type PublishResultDto,
  type SummaryRow,
} from "@rnr/shared";
import type {
  CommentAnchor,
  CommentTargetRef,
  PostCommentRequest,
} from "../domain/gateway/ports.ts";
import type { FindingDomainModel } from "../domain/model/finding.domain-model.ts";
import {
  isAddedLine,
  type ReviewDomainModel,
} from "../domain/model/review.domain-model.ts";
import type { AppDeps } from "./deps.ts";
import { NotFoundError } from "./handoff.use-case.ts";
import {
  generatedComment,
  resolveFormat,
  resolveTarget,
} from "./review-query.use-case.ts";

export class PublishFindingsUseCase {
  constructor(private readonly deps: AppDeps) {}

  async execute(
    reviewId: string,
    req: PublishRequest,
  ): Promise<PublishResultDto> {
    const review = this.deps.repo.getReview(reviewId);
    if (!review) throw new NotFoundError(`Revisión ${reviewId} no encontrada`);
    const wanted = new Set(req.findingIds);
    const findings = this.deps.repo
      .listFindings(reviewId)
      .filter(
        (f) =>
          wanted.has(f.id) &&
          f.publishedCommentId === null &&
          (f.status === "accepted" || f.status === "edited"),
      );

    const kind = resolveTarget(
      review,
      req.target === "auto" ? this.deps.settings.commentTarget : req.target,
    );
    const format = resolveFormat(kind, this.deps.settings.suggestionFormat);
    const target: CommentTargetRef = {
      commitId: review.commit.commitId,
      kind,
      project: review.commit.project,
      pullRequestId: review.commit.pullRequestId,
      repo: review.commit.repo,
    };

    const requests: {
      finding: FindingDomainModel | null;
      req: PostCommentRequest;
    }[] = findings.map((f) => ({
      finding: f,
      req: {
        anchor: this.anchorFor(review, f, kind),
        target,
        text: f.customComment ?? generatedComment(f, format),
      },
    }));
    if (req.includeSummary && findings.length) {
      requests.push({
        finding: null,
        req: {
          anchor: null,
          target,
          text: buildSummaryMarkdown(
            summaryRows(findings, this.deps.rules.skills()),
            findings.length,
            review.commit.shortId,
          ),
        },
      });
    }

    const result: PublishResultDto = {
      dryRun: req.dryRun,
      errors: [],
      payloads: requests.map(({ finding, req: r }) => ({
        ...this.deps.bitbucket.buildCommentRequest(r),
        findingId: finding?.id ?? null,
      })),
      posted: 0,
      target: kind,
    };
    if (req.dryRun) return result;

    for (const { finding, req: r } of requests) {
      try {
        const { id } = await this.deps.bitbucket.postComment(r).catch((e) => {
          // Bitbucket rechaza líneas de contexto fuera del diff: se publica a nivel de archivo.
          if (r.anchor?.lineType !== "CONTEXT") throw e;
          const { fileType, line, lineType, ...fileAnchor } = r.anchor;
          return this.deps.bitbucket.postComment({ ...r, anchor: fileAnchor });
        });
        result.posted++;
        if (finding) {
          finding.publishedCommentId = id;
          this.deps.repo.saveFinding(finding);
        }
      } catch (e) {
        result.errors.push({
          findingId: finding?.id ?? null,
          message: (e as Error).message,
        });
      }
    }
    if (!result.errors.length) {
      review.status = "published";
      this.deps.repo.saveReview(review);
    }
    return result;
  }

  private anchorFor(
    review: ReviewDomainModel,
    f: FindingDomainModel,
    kind: "commit" | "pull-request",
  ): CommentAnchor {
    const added = (line: number) => isAddedLine(review.commit, f.file, line);
    const line =
      f.suggestion && added(f.suggestion.startLine)
        ? f.suggestion.startLine
        : f.line;
    const base: CommentAnchor =
      kind === "pull-request" &&
      review.commit.kind !== "pull-request" &&
      review.commit.parentId
        ? {
            diffType: "COMMIT",
            fromHash: review.commit.parentId,
            path: f.file,
            toHash: review.commit.commitId,
          }
        : { path: f.file };
    return {
      ...base,
      fileType: "TO",
      line,
      lineType: added(line) ? "ADDED" : "CONTEXT",
    };
  }
}

function summaryRows(
  findings: FindingDomainModel[],
  skills: SkillDescriptor[],
): SummaryRow[] {
  const skillIds = [
    ...new Set([...skills.map((s) => s.skill), ...findings.map((f) => f.skill)]),
  ];
  return skillIds.flatMap((skill) => {
    const mine = findings.filter((f) => f.skill === skill);
    return categoriesFor(skills, skill, mine.map((f) => f.categoryId)).map(
      (c) => ({ c, items: mine.filter((f) => f.categoryId === c.id) }),
    );
  }).map(({ c, items }) => {
    const n = (s: FindingDomainModel["severity"]) =>
      items.filter((f) => f.severity === s).length;
    return {
      critical: n("CRITICAL"),
      high: n("HIGH"),
      label: c.label,
      low: n("LOW"),
      medium: n("MEDIUM"),
    };
  }).filter((r) => r.critical + r.high + r.medium + r.low > 0);
}

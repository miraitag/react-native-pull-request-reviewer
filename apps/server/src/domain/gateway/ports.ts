/**
 * Puertos del dominio. La capa de aplicación sólo conoce estas interfaces;
 * las implementaciones reales o mock se eligen en el composition root.
 */
import type { AiFindingResult, SkillId } from '@rnr/shared';
import type { FindingDomainModel, ScanHitDomainModel } from '../model/finding.domain-model.ts';
import type { CommitDomainModel, ReviewDomainModel } from '../model/review.domain-model.ts';
import type { RuleDomainModel, SkillInfoDomainModel } from '../model/rule.domain-model.ts';

export interface CommitLocator {
  commitId: string;
  project: string;
  pullRequestId: number | null;
  repo: string;
}

export interface CommentAnchor {
  diffType?: 'COMMIT' | 'EFFECTIVE';
  fileType?: 'TO' | 'FROM';
  fromHash?: string;
  line?: number;
  lineType?: 'ADDED' | 'CONTEXT' | 'REMOVED';
  path: string;
  toHash?: string;
}

export interface CommentTargetRef {
  commitId: string;
  kind: 'commit' | 'pull-request';
  project: string;
  pullRequestId: number | null;
  repo: string;
}

export interface PostCommentRequest {
  anchor: CommentAnchor | null;
  target: CommentTargetRef;
  text: string;
}

export interface BitbucketGateway {
  buildCommentRequest(req: PostCommentRequest): { body: unknown; url: string };
  getCommit(ref: CommitLocator): Promise<CommitDomainModel>;
  getServerVersion(): Promise<string | null>;
  ping(): Promise<string>;
  postComment(req: PostCommentRequest): Promise<{ id: number }>;
}

export interface WorkspaceGateway {
  /** Deja el clon en el commit y devuelve la ruta raíz. */
  prepare(commit: CommitDomainModel): Promise<string>;
  readFile(commit: CommitDomainModel, path: string): Promise<string>;
}

export interface ScanRequest {
  /** Commit padre: el escáner usa --scope=diff --base=<parent>. null = --scope=full. */
  base: string | null;
  root: string;
  skill: SkillId;
}

export interface ScannerGateway {
  scan(req: ScanRequest): Promise<ScanHitDomainModel[]>;
}

export interface RuleCatalogGateway {
  getRule(skill: SkillId, ruleId: string): RuleDomainModel | null;
  skills(): SkillInfoDomainModel[];
}

export interface AiHitInput {
  file: string;
  id: string;
  /** Firmas exportadas de los imports relativos (alcance diff+importers). */
  imports?: string;
  line: number;
  note: string;
  snippet: { startLine: number; text: string };
}

export interface AiBatch {
  hits: AiHitInput[];
  profile: string | null;
  rule: RuleDomainModel;
}

export interface AiReviewGateway {
  readonly source: 'bridge' | 'fixture';
  health(): Promise<string>;
  review(batch: AiBatch): Promise<AiFindingResult[]>;
}

export interface AiCacheRepository {
  get(key: string): AiFindingResult | null;
  set(key: string, value: AiFindingResult): void;
}

export interface ReviewRepository {
  deleteReview(id: string): void;
  getFinding(id: string): FindingDomainModel | null;
  getReview(id: string): ReviewDomainModel | null;
  listFindings(reviewId: string): FindingDomainModel[];
  listReviews(limit: number): ReviewDomainModel[];
  replaceFindings(reviewId: string, findings: FindingDomainModel[]): void;
  saveFinding(finding: FindingDomainModel): void;
  saveReview(review: ReviewDomainModel): void;
}

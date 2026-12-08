import type {
  CreateReviewRequest,
  DeleteReviewsRequest,
  PublishRequest,
  UpdateFindingRequest,
} from "@rnr/shared";
import type { Result } from "../../core/result.ts";
import type {
  ConfigDomainModel,
  ConnectionTestDomainModel,
  FileDomainModel,
  FindingDomainModel,
  HandoffPacketDomainModel,
  PublishResultDomainModel,
  ReviewDomainModel,
  ReviewSummaryDomainModel,
  RuleStatDomainModel,
} from "../model/review.domain-model.ts";

export interface ReviewGateway {
  create(req: CreateReviewRequest): Promise<Result<ReviewDomainModel>>;
  generateSuggestion(
    findingId: string,
    instruction?: string,
  ): Promise<Result<FindingDomainModel>>;
  getFile(reviewId: string, path: string): Promise<Result<FileDomainModel>>;
  getFindings(
    reviewId: string,
    includeFalsePositives?: boolean,
  ): Promise<Result<FindingDomainModel[]>>;
  getHandoff(reviewId: string): Promise<Result<HandoffPacketDomainModel>>;
  getHandoffSample(reviewId: string): Promise<Result<string>>;
  getSummary(reviewId: string): Promise<Result<ReviewSummaryDomainModel>>;
  importHandoff(
    reviewId: string,
    json: string,
  ): Promise<Result<{ applied: number; ignored: number }>>;
  list(): Promise<Result<ReviewDomainModel[]>>;
  publish(
    reviewId: string,
    req: PublishRequest,
  ): Promise<Result<PublishResultDomainModel>>;
  remove(reviewId: string): Promise<Result<void>>;
  /** Aceptados / descartados / pendientes por regla en todas las revisiones. */
  ruleStats(): Promise<Result<RuleStatDomainModel[]>>;
  setCompleted(
    reviewId: string,
    completed: boolean,
  ): Promise<Result<ReviewDomainModel>>;
  removeMany(
    req: DeleteReviewsRequest,
  ): Promise<Result<{ deleted: number; skipped: number }>>;
  updateFinding(
    findingId: string,
    req: UpdateFindingRequest,
  ): Promise<Result<FindingDomainModel>>;
}

export interface ConfigGateway {
  get(): Promise<Result<ConfigDomainModel>>;
  test(): Promise<Result<ConnectionTestDomainModel>>;
  update(values: Record<string, string>): Promise<Result<ConfigDomainModel>>;
}

import type {
  ConfigDto,
  ConnectionTestDto,
  CreateReviewRequest,
  FileContentDto,
  FindingDto,
  HandoffPacketDto,
  PublishRequest,
  PublishResultDto,
  ReviewDto,
  ReviewSummaryDto,
  UpdateFindingRequest,
} from '@rnr/shared';
import type { HttpClient } from '../../core/http/http-client.ts';
import { Result } from '../../core/result.ts';
import type { ConfigGateway, ReviewGateway } from '../../domain/gateway/review.gateway.ts';
import { ReviewMapper } from '../mapper/review.mapper.ts';

const map = <A, B>(r: Result<A>, fn: (a: A) => B): Result<B> => (r.ok ? Result.success(fn(r.value)) : r);

export class ReviewGatewayImpl implements ReviewGateway {
  constructor(private readonly http: HttpClient) {}

  async list() {
    return map(await this.http.get<ReviewDto[]>('/reviews'), (xs) => xs.map(ReviewMapper.toDomainModel));
  }

  async create(req: CreateReviewRequest) {
    return map(await this.http.post<ReviewDto>('/reviews', req), ReviewMapper.toDomainModel);
  }

  async getSummary(reviewId: string) {
    return map(await this.http.get<ReviewSummaryDto>(`/reviews/${reviewId}`), ReviewMapper.summaryToDomainModel);
  }

  getFindings(reviewId: string, includeFalsePositives = false) {
    return this.http.get<FindingDto[]>(`/reviews/${reviewId}/findings${includeFalsePositives ? '?falsePositives=1' : ''}`);
  }

  async getFile(reviewId: string, path: string) {
    return map(await this.http.get<FileContentDto>(`/reviews/${reviewId}/file?path=${encodeURIComponent(path)}`), ReviewMapper.fileToDomainModel);
  }

  updateFinding(findingId: string, req: UpdateFindingRequest) {
    return this.http.patch<FindingDto>(`/findings/${findingId}`, req);
  }

  generateSuggestion(findingId: string, instruction?: string) {
    return this.http.post<FindingDto>(`/findings/${findingId}/ai`, instruction ? { instruction } : {});
  }

  getHandoff(reviewId: string) {
    return this.http.get<HandoffPacketDto>(`/reviews/${reviewId}/handoff`);
  }

  async getHandoffSample(reviewId: string) {
    return map(await this.http.get<{ json: string }>(`/reviews/${reviewId}/handoff/sample`), (x) => x.json);
  }

  importHandoff(reviewId: string, json: string) {
    return this.http.post<{ applied: number; ignored: number }>(`/reviews/${reviewId}/handoff/import`, { json });
  }

  publish(reviewId: string, req: PublishRequest) {
    return this.http.post<PublishResultDto>(`/reviews/${reviewId}/publish`, req);
  }

  remove(reviewId: string) {
    return this.http.delete(`/reviews/${reviewId}`);
  }
}

export class ConfigGatewayImpl implements ConfigGateway {
  constructor(private readonly http: HttpClient) {}

  get() {
    return this.http.get<ConfigDto>('/config');
  }

  update(values: Record<string, string>) {
    return this.http.put<ConfigDto>('/config', values);
  }

  test() {
    return this.http.post<ConnectionTestDto>('/config/test');
  }
}

import type { FileContentDto, ReviewDto, ReviewSummaryDto } from '@rnr/shared';
import type { FileDomainModel, ReviewDomainModel, ReviewSummaryDomainModel } from '../../domain/model/review.domain-model.ts';

export const ReviewMapper = {
  fileToDomainModel: (dto: FileContentDto): FileDomainModel => ({ addedLines: new Set(dto.addedLines), lines: dto.content.replace(/\r?\n$/, '').split(/\r?\n/), path: dto.path }),
  summaryToDomainModel: (dto: ReviewSummaryDto): ReviewSummaryDomainModel => ({ ...dto, review: ReviewMapper.toDomainModel(dto.review) }),
  toDomainModel: (dto: ReviewDto): ReviewDomainModel => ({ ...dto, createdAtDate: new Date(dto.createdAt) }),
};

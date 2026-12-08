/**
 * Modelos de dominio del front. El lenguaje es el mismo del contrato con el
 * servidor (@rnr/shared), así que se reutilizan esos tipos; los mappers de
 * data/ son el único lugar que los toca si el contrato cambia.
 */
import type {
  CategoryStatDto,
  ConfigDto,
  ConnectionTestDto,
  ContextStatsDto,
  FindingDto,
  HandoffPacketDto,
  PublishResultDto,
  ReviewDto,
  RuleStatDto,
} from '@rnr/shared';

export type ReviewDomainModel = ReviewDto & { createdAtDate: Date };
export type FindingDomainModel = FindingDto;
export type CategoryStatDomainModel = CategoryStatDto;
export type ContextStatsDomainModel = ContextStatsDto;
export type HandoffPacketDomainModel = HandoffPacketDto;
export type PublishResultDomainModel = PublishResultDto;
export type ConfigDomainModel = ConfigDto;
export type RuleStatDomainModel = RuleStatDto;
export type ConnectionTestDomainModel = ConnectionTestDto;

export interface ReviewSummaryDomainModel {
  categories: CategoryStatDomainModel[];
  context: ContextStatsDomainModel;
  review: ReviewDomainModel;
}

export interface FileDomainModel {
  addedLines: Set<number>;
  lines: string[];
  path: string;
}

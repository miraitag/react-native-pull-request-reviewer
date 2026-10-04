import type { AiMode } from '@rnr/shared';
import type {
  AiCacheRepository,
  AiReviewGateway,
  BitbucketGateway,
  ReviewRepository,
  RuleCatalogGateway,
  ScannerGateway,
  WorkspaceGateway,
} from '../domain/gateway/ports.ts';

/** Dependencias que reciben los casos de uso (inyectadas desde el composition root). */
export interface AppDeps {
  ai: AiReviewGateway | null;
  aiCache: AiCacheRepository;
  bitbucket: BitbucketGateway;
  repo: ReviewRepository;
  rules: RuleCatalogGateway;
  scanner: ScannerGateway;
  settings: {
    aiConcurrency: number;
    aiMode: AiMode;
    commentTarget: 'auto' | 'commit' | 'pull-request';
    handoffDir: string;
    maxContextTokens: number;
    snippetRadius: number;
    suggestionFormat: 'auto' | 'suggestion' | 'diff';
    useMock: boolean;
  };
  workspace: WorkspaceGateway;
}

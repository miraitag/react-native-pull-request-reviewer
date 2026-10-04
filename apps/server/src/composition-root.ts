/**
 * Composition root: el único lugar que conoce implementaciones concretas.
 * Con USE_MOCK=true se cambian Bitbucket, workspace e IA por fixtures sin
 * tocar casos de uso ni la web.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ConfigDto, ConnectionTestDto } from '@rnr/shared';
import { FIXTURES_DIR, loadEnv, type Env } from './config/env.ts';
import type { AppDeps } from './application/deps.ts';
import { CreateReviewUseCase } from './application/create-review.use-case.ts';
import { HandoffUseCase } from './application/handoff.use-case.ts';
import { PublishFindingsUseCase } from './application/publish-findings.use-case.ts';
import { ReviewQueryUseCase } from './application/review-query.use-case.ts';
import { AiOnDemandUseCase } from './application/ai-on-demand.use-case.ts';
import { BitbucketHttpGateway } from './infrastructure/bitbucket/bitbucket-http.gateway.ts';
import { BitbucketMockGateway } from './infrastructure/bitbucket/bitbucket-mock.gateway.ts';
import { GitWorkspaceGateway } from './infrastructure/workspace/git-workspace.gateway.ts';
import { FixtureWorkspaceGateway } from './infrastructure/workspace/fixture-workspace.gateway.ts';
import { FixtureScannerGateway, SkillsScannerGateway } from './infrastructure/scanner/skills-scanner.gateway.ts';
import { MarkdownRuleCatalog } from './infrastructure/rules/markdown-rule-catalog.ts';
import { CopilotBridgeAdapter } from './infrastructure/ai/copilot-bridge.adapter.ts';
import { FixtureAiAdapter } from './infrastructure/ai/fixture-ai.adapter.ts';
import { SqliteAiCache, SqliteReviewRepository, openDatabase } from './infrastructure/persistence/sqlite.database.ts';

export interface Container {
  config(): ConfigDto;
  createReview: CreateReviewUseCase;
  deps: AppDeps;
  env: Env;
  handoff: HandoffUseCase;
  onDemand: AiOnDemandUseCase;
  publish: PublishFindingsUseCase;
  query: ReviewQueryUseCase;
  testConnections(): Promise<ConnectionTestDto>;
}

const dbs = new Map<string, DatabaseSync>();

export function buildContainer(env: Env = loadEnv()): Container {
  const db = dbs.get(env.dbPath) ?? openDatabase(env.dbPath);
  dbs.set(env.dbPath, db);

  const rules = new MarkdownRuleCatalog(env.skillsDir);
  const skillsFound = rules.skills().every((s) => existsSync(s.scannerPath));
  const mockRepo = join(FIXTURES_DIR, 'repo');

  const deps: AppDeps = {
    ai: env.AI_MODE !== 'bridge' ? null : env.USE_MOCK ? new FixtureAiAdapter(FIXTURES_DIR) : new CopilotBridgeAdapter(env.COPILOT_BRIDGE_URL, env.COPILOT_BRIDGE_TOKEN),
    aiCache: new SqliteAiCache(db),
    bitbucket: env.USE_MOCK ? new BitbucketMockGateway(FIXTURES_DIR, env.BITBUCKET_BASE_URL) : new BitbucketHttpGateway(env.BITBUCKET_BASE_URL, env.BITBUCKET_TOKEN),
    repo: new SqliteReviewRepository(db),
    rules,
    scanner: env.USE_MOCK && !skillsFound ? new FixtureScannerGateway(join(FIXTURES_DIR, 'scanner-output')) : new SkillsScannerGateway(env.skillsDir),
    settings: {
      aiConcurrency: env.AI_CONCURRENCY,
      aiMode: env.AI_MODE,
      commentTarget: env.BITBUCKET_COMMENT_TARGET,
      handoffDir: env.handoffDir,
      maxContextTokens: env.MAX_CONTEXT_TOKENS,
      snippetRadius: env.SNIPPET_RADIUS,
      suggestionFormat: env.BITBUCKET_SUGGESTION_FORMAT,
      useMock: env.USE_MOCK,
    },
    workspace: env.USE_MOCK ? new FixtureWorkspaceGateway(mockRepo) : new GitWorkspaceGateway(env.workspaceDir, env.BITBUCKET_BASE_URL, env.BITBUCKET_TOKEN),
  };

  return {
    config: () => ({
      aiMode: env.AI_MODE,
      bitbucketBaseUrl: env.BITBUCKET_BASE_URL,
      bridgeUrl: env.COPILOT_BRIDGE_URL,
      commentTarget: env.BITBUCKET_COMMENT_TARGET,
      handoffDir: env.HANDOFF_DIR,
      hasBridgeToken: env.COPILOT_BRIDGE_TOKEN.length > 0,
      hasToken: env.BITBUCKET_TOKEN.length > 0,
      maxContextTokens: env.MAX_CONTEXT_TOKENS,
      skills: rules.skills().map((s) => ({ found: s.found, path: s.path, rules: s.rules, skill: s.skill, version: s.version })),
      snippetRadius: env.SNIPPET_RADIUS,
      suggestionFormat: env.BITBUCKET_SUGGESTION_FORMAT,
      shellOverrides: env.shellOverrides,
      useMock: env.USE_MOCK,
      workspaceDir: env.WORKSPACE_DIR,
    }),
    createReview: new CreateReviewUseCase(deps),
    deps,
    env,
    handoff: new HandoffUseCase(deps),
    onDemand: new AiOnDemandUseCase(deps),
    publish: new PublishFindingsUseCase(deps),
    query: new ReviewQueryUseCase(deps),
    testConnections: async () => {
      const probe = async (fn: () => Promise<string>) => fn().then((message) => ({ message, ok: true }), (e: Error) => ({ message: e.message, ok: false }));
      const skills = rules.skills();
      return {
        bitbucket: await probe(() => deps.bitbucket.ping()),
        bridge: env.AI_MODE !== 'bridge'
          ? { message: `AI_MODE=${env.AI_MODE}: no se usa el puente`, ok: true }
          : await probe(() => deps.ai!.health()),
        skills: skills.every((s) => s.found)
          ? { message: skills.map((s) => `${s.skill} ${s.version ?? ''} · ${s.rules} reglas`).join(' · '), ok: true }
          : { message: `No se encontraron las skills en ${env.skillsDir}${env.USE_MOCK ? ' (el mock usa salidas grabadas)' : ''}`, ok: env.USE_MOCK },
      };
    },
  };
}

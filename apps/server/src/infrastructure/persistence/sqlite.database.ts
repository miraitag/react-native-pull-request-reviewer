/**
 * Persistencia local con node:sqlite (incluido en Node ≥ 22.13): sin módulos
 * nativos que compilar, útil en equipos corporativos con descargas limitadas.
 * Se guardan documentos JSON con columnas indexadas para los filtros.
 */
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AiFindingResult } from "@rnr/shared";
import {
  suppressionKey,
  type FindingDomainModel,
} from "../../domain/model/finding.domain-model.ts";
import {
  repoKey,
  type ReviewDomainModel,
} from "../../domain/model/review.domain-model.ts";
import type {
  AiCacheRepository,
  ReviewRepository,
  SuppressionRepository,
} from "../../domain/gateway/ports.ts";

export function openDatabase(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  const hadSuppressions = !!db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'suppressions'")
    .get();
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS findings (id TEXT PRIMARY KEY, review_id TEXT NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS findings_review ON findings(review_id);
    CREATE TABLE IF NOT EXISTS ai_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS suppressions (repo_key TEXT NOT NULL, key TEXT NOT NULL, finding_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (repo_key, key));
  `);
  // El id de la categoría de nombres ahora sale de _sections.md: "(naming)".
  db.exec(`UPDATE findings SET data = json_set(data, '$.categoryId', 'naming')
    WHERE json_extract(data, '$.skill') = 'architecture' AND json_extract(data, '$.categoryId') = 'names'`);
  if (!hadSuppressions) backfillSuppressions(db);
  return db;
}

/** Primera vez: los descartes ya hechos en revisiones anteriores se recuerdan desde ya. */
function backfillSuppressions(db: DatabaseSync): void {
  const reviews = new SqliteReviewRepository(db);
  const store = new SqliteSuppressionRepository(db);
  db.exec("BEGIN");
  try {
    for (const r of reviews.listReviews(100_000))
      for (const f of reviews.listFindings(r.id))
        if (f.status === "discarded" && !f.autoDiscarded)
          store.add(repoKey(r.commit), suppressionKey(f), f.id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export class SqliteSuppressionRepository implements SuppressionRepository {
  constructor(private readonly db: DatabaseSync) {}

  add(repo: string, key: string, findingId: string): void {
    this.db
      .prepare(
        "INSERT OR IGNORE INTO suppressions (repo_key, key, finding_id, created_at) VALUES (?, ?, ?, ?)",
      )
      .run(repo, key, findingId, new Date().toISOString());
  }

  keys(repo: string): Set<string> {
    const rows = this.db
      .prepare("SELECT key FROM suppressions WHERE repo_key = ?")
      .all(repo) as { key: string }[];
    return new Set(rows.map((r) => r.key));
  }

  remove(repo: string, key: string): void {
    this.db
      .prepare("DELETE FROM suppressions WHERE repo_key = ? AND key = ?")
      .run(repo, key);
  }
}

export class SqliteReviewRepository implements ReviewRepository {
  constructor(private readonly db: DatabaseSync) {}

  saveReview(review: ReviewDomainModel): void {
    this.db
      .prepare(
        "INSERT INTO reviews (id, created_at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
      )
      .run(review.id, review.createdAt, JSON.stringify(review));
  }

  getReview(id: string): ReviewDomainModel | null {
    const row = this.db
      .prepare("SELECT data FROM reviews WHERE id = ?")
      .get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as ReviewDomainModel) : null;
  }

  listReviews(limit: number): ReviewDomainModel[] {
    const rows = this.db
      .prepare("SELECT data FROM reviews ORDER BY created_at DESC LIMIT ?")
      .all(limit) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as ReviewDomainModel);
  }

  deleteReview(id: string): void {
    this.db.prepare("DELETE FROM findings WHERE review_id = ?").run(id);
    this.db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
  }

  deleteAllReviews(keepIds: string[]): number {
    const keep = new Set(keepIds);
    const ids = (
      this.db.prepare("SELECT id FROM reviews").all() as { id: string }[]
    )
      .map((r) => r.id)
      .filter((id) => !keep.has(id));
    this.db.exec("BEGIN");
    try {
      for (const id of ids) this.deleteReview(id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return ids.length;
  }

  replaceFindings(reviewId: string, findings: FindingDomainModel[]): void {
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM findings WHERE review_id = ?").run(reviewId);
      const insert = this.db.prepare(
        "INSERT INTO findings (id, review_id, data) VALUES (?, ?, ?)",
      );
      for (const f of findings) insert.run(f.id, reviewId, JSON.stringify(f));
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  saveFinding(finding: FindingDomainModel): void {
    this.db
      .prepare("UPDATE findings SET data = ? WHERE id = ?")
      .run(JSON.stringify(finding), finding.id);
  }

  getFinding(id: string): FindingDomainModel | null {
    const row = this.db
      .prepare("SELECT data FROM findings WHERE id = ?")
      .get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as FindingDomainModel) : null;
  }

  allFindings(): FindingDomainModel[] {
    const rows = this.db
      .prepare("SELECT data FROM findings ORDER BY rowid")
      .all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as FindingDomainModel);
  }

  listFindings(reviewId: string): FindingDomainModel[] {
    const rows = this.db
      .prepare("SELECT data FROM findings WHERE review_id = ? ORDER BY rowid")
      .all(reviewId) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as FindingDomainModel);
  }
}

/** Caché de respuestas de IA por hash(regla + fragmento): mismo código, cero tokens. */
export class SqliteAiCache implements AiCacheRepository {
  constructor(private readonly db: DatabaseSync) {}

  get(key: string): AiFindingResult | null {
    const row = this.db
      .prepare("SELECT data FROM ai_cache WHERE key = ?")
      .get(key) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as AiFindingResult) : null;
  }

  set(key: string, value: AiFindingResult): void {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO ai_cache (key, data, created_at) VALUES (?, ?, ?)",
      )
      .run(key, JSON.stringify(value), new Date().toISOString());
  }
}

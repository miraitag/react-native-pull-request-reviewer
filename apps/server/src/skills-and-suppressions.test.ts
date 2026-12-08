/** Autoverificación de las skills dinámicas y de los descartes recordados: pnpm --filter @rnr/server test */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MarkdownRuleCatalog } from "./infrastructure/rules/markdown-rule-catalog.ts";
import {
  SqliteReviewRepository,
  SqliteSuppressionRepository,
  openDatabase,
} from "./infrastructure/persistence/sqlite.database.ts";
import { suppressionKey, type FindingDomainModel } from "./domain/model/finding.domain-model.ts";
import type { ReviewDomainModel } from "./domain/model/review.domain-model.ts";

function fakeSkill(root: string, folder: string, id: string, sections: string) {
  const dir = join(root, "skills", folder);
  mkdirSync(join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "rules"), { recursive: true });
  writeFileSync(join(dir, "scripts", "scan.mjs"), `run({\n  skill: "${id}",\n  title: "X",\n});\n`);
  writeFileSync(join(dir, "rules", "_sections.md"), sections);
  writeFileSync(join(dir, "rules", "a-rule.md"), "---\ntitle: A rule\nimpact: HIGH\n---\n\nBody.\n");
  writeFileSync(join(dir, "metadata.json"), '{"version":"9.1.0"}');
}

test("descubre skills, id de scan.mjs y categorías de _sections.md", () => {
  const root = mkdtempSync(join(tmpdir(), "rnr-skills-"));
  fakeSkill(root, "b-quality", "code-quality", "## 2. TypeScript (ts)\n\n## 1. Components (components)\n");
  fakeSkill(root, "a-arch", "architecture", "## 1. Names — Cross-cutting (naming)\n## 0. Boundaries — Dependency rule (layer)\n");
  mkdirSync(join(root, "skills", "no-scanner")); // sin scripts/scan.mjs: se ignora
  const catalog = new MarkdownRuleCatalog(root, {
    categories: { "architecture/naming": "Nombres" },
    notes: {},
    rules: {},
    skills: { architecture: { label: "Arquitectura", subtitle: "adentro hacia afuera" } },
  });
  const skills = catalog.skills();
  assert.deepEqual(skills.map((s) => s.skill), ["architecture", "code-quality"]);
  assert.equal(skills[0]!.label, "Arquitectura");
  assert.equal(skills[1]!.label, "code-quality"); // sin traducción: el id
  assert.deepEqual(skills[0]!.categories.map((c) => [c.id, c.scannerName, c.label]), [
    ["layer", "Boundaries", "Boundaries"],
    ["naming", "Names", "Nombres"],
  ]);
  assert.equal(skills[0]!.version, "9.1.0");
  assert.equal(skills[0]!.rules, 1);
  assert.ok(catalog.getRule("architecture", "a-rule"));
  assert.equal(catalog.categoryFor("architecture", "names ").id, "naming");
  assert.deepEqual(catalog.categoryFor("architecture", "Host Contracts"), {
    id: "host-contracts",
    label: "Host Contracts",
    order: 900,
    scannerName: "Host Contracts",
  });
});

test("sin skills: usa las de respaldo (mock) sin categorías", () => {
  const root = mkdtempSync(join(tmpdir(), "rnr-empty-"));
  const skills = new MarkdownRuleCatalog(root, undefined, ["architecture"]).skills();
  assert.deepEqual(skills.map((s) => [s.skill, s.found, s.categories.length]), [["architecture", false, 0]]);
});

test("los descartes existentes se recuerdan y 'names' migra a 'naming'", () => {
  const path = join(mkdtempSync(join(tmpdir(), "rnr-db-")), "r.db");
  const db = openDatabase(path);
  const repo = new SqliteReviewRepository(db);
  repo.saveReview({
    commit: { project: "dfmex", repo: "My-Repo" },
    createdAt: "2026-12-01T00:00:00Z",
    id: "r1",
  } as ReviewDomainModel);
  const finding = (id: string, status: FindingDomainModel["status"]) =>
    ({
      categoryId: "names",
      file: "src/a.ts",
      id,
      note: "",
      reviewId: "r1",
      ruleId: "naming-conventions",
      skill: "architecture",
      status,
      text: `  const ${id} = 1;  `,
    }) as FindingDomainModel;
  repo.replaceFindings("r1", [finding("x", "discarded"), finding("y", "accepted")]);
  // Simula una base anterior a la tabla de supresiones.
  db.exec("DROP TABLE suppressions");
  db.close();

  const reopened = openDatabase(path);
  const keys = new SqliteSuppressionRepository(reopened).keys("DFMEX/my-repo");
  assert.deepEqual([...keys], [suppressionKey(finding("x", "discarded"))]);
  assert.equal(keys.has("architecture|naming-conventions|src/a.ts|const x = 1;"), true);
  const migrated = new SqliteReviewRepository(reopened).listFindings("r1");
  assert.deepEqual(migrated.map((f) => f.categoryId), ["naming", "naming"]);
  reopened.close();
});

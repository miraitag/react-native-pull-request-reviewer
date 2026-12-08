import {
  SEVERITY_ORDER,
  resolveCategory,
  type Severity,
  type SkillDescriptor,
} from "@rnr/shared";
import type { ReviewSummaryDomainModel } from "../../../../domain/model/review.domain-model.ts";
import type {
  CategoryCardUiModel,
  SummaryUiModel,
} from "../model/summary.ui-model.ts";

const SEVERITIES: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const k = (n: number) => `${(n / 1000).toFixed(1)}k`;

export const SummaryMapper = {
  toUiModel: (
    s: ReviewSummaryDomainModel,
    skills: SkillDescriptor[],
  ): SummaryUiModel => {
    const r = s.review;
    const all = s.categories;
    const total = all.reduce((n, c) => n + c.total, 0);
    const reviewed = all.reduce((n, c) => n + c.reviewed, 0);
    const sev = (x: Severity) => all.reduce((n, c) => n + c.bySeverity[x], 0);

    const groups = [...new Set(all.map((x) => x.skill))]
      .map((skill) => {
        const skillInfo = skills.find((x) => x.skill === skill);
        const cards: CategoryCardUiModel[] = all
          .filter((x) => x.skill === skill)
          .map((stat) => {
            const c = resolveCategory(skills, skill, stat.categoryId);
            const worst =
              SEVERITIES.find((x) => stat.bySeverity[x] > 0) ?? null;
            return {
              clean: stat.total === 0,
              id: c.id,
              label: c.label,
              order: String(c.order).padStart(2, "0"),
              reviewed: stat.reviewed,
              rules: [...stat.rules]
                .sort(
                  (a, b) =>
                    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
                    b.count - a.count,
                )
                .map(({ count, ruleId, ruleTitle }) => ({ count, ruleId, ruleTitle })),
              segments: SEVERITIES.filter((x) => stat.bySeverity[x] > 0).map(
                (x) => ({
                  severity: x,
                  width: `${(stat.bySeverity[x] / stat.total) * 100}%`,
                }),
              ),
              total: stat.total,
              worst,
            };
          });
        const groupTotal = cards.reduce((n, c) => n + c.total, 0);
        return {
          cards,
          skill,
          subtitle: `${groupTotal} hallazgos${skillInfo?.subtitle ? ` · ${skillInfo.subtitle}` : ""}`,
          title: skillInfo?.label ?? skill,
          total: groupTotal,
        };
      })
      .filter((g) => g.cards.length > 0);

    const c = s.context;
    const isPr = r.kind === "pull-request";

    return {
      commitFacts: [
        { label: "Autor", value: r.author || "—" },
        { label: "Repositorio", value: `${r.project}/${r.repo}` },
        ...(r.branches
          ? [{ label: "Ramas", value: `${r.branches.from} → ${r.branches.to}` }]
          : []),
        ...(isPr
          ? [{ label: "Último commit", value: r.shortId }]
          : r.pullRequestId !== null
            ? [{ label: "Pull request", value: `#${r.pullRequestId}` }]
            : []),
        {
          label: "Cambios",
          value: `${r.filesChanged} archivos · +${r.additions} −${r.deletions}`,
        },
        ...(r.baseline
          ? [
              {
                label: "Incremental",
                value: `desde ${r.baseline.shortId}, ${r.baseline.inherited} heredados`,
              },
            ]
          : []),
      ],
      cta:
        total > reviewed
          ? {
              label: reviewed
                ? `Continuar revisión (${total - reviewed} pendientes)`
                : "Empezar revisión",
              path: "/findings",
            }
          : { label: "Ir a envío", path: "/publish" },
      contextRows: [
        {
          label: `Reglas con hits (${c.rulesLoaded} de ${c.rulesTotal})`,
          value: String(c.rulesLoaded),
        },
        { label: "Fragmentos de código enviados", value: String(c.snippets) },
        {
          label: "Versión de las skills",
          value:
            Object.entries(r.skillVersions)
              .map(([skill, v]) => `${skill} ${v ?? "?"}`)
              .join(" · ") || "no registrada",
        },
        { label: "Modo de IA", value: r.aiMode },
        { label: "Formato de sugerencia", value: r.suggestionFormat },
      ],
      falsePositives: c.falsePositives,
      groups,
      kpis: [
        {
          label: "Hallazgos confirmados",
          sub: `${c.falsePositives} falsos positivos quitados por la IA`,
          tone: "default",
          value: String(total),
        },
        {
          label: "Críticos",
          sub: "atiéndelos primero",
          tone: "crit",
          value: String(sev("CRITICAL")),
        },
        {
          label: "Altos / Medios",
          sub: `${sev("LOW")} bajos`,
          tone: "default",
          value: `${sev("HIGH")} / ${sev("MEDIUM")}`,
        },
        {
          label: "Revisados por ti",
          sub: "nada se envía sin tu aprobación",
          tone: "accent",
          value: `${reviewed} / ${total}`,
        },
      ],
      message: r.message,
      shortId: isPr ? `PR #${r.pullRequestId}` : r.shortId,
      tokenPct: Math.min(100, (c.estimatedTokens / c.maxTokens) * 100),
      tokenText: `${k(c.estimatedTokens)} / ${k(c.maxTokens)}`,
      webUrl: r.webUrl,
    };
  },
};

import type { FastifyInstance, FastifyReply } from "fastify";
import { z, ZodError } from "zod";
import {
  createReviewRequestSchema,
  deleteReviewsRequestSchema,
  handoffImportRequestSchema,
  publishRequestSchema,
  updateConfigRequestSchema,
  updateFindingRequestSchema,
} from "@rnr/shared";
import type { Container } from "../../composition-root.ts";
import { FIXTURES_DIR, writeEnvLocal } from "../../config/env.ts";
import {
  InvalidCommitUrlError,
  InvalidReviewRequestError,
} from "../../application/create-review.use-case.ts";
import { NotFoundError } from "../../application/handoff.use-case.ts";
import { AiUnavailableError } from "../../application/ai-on-demand.use-case.ts";

export interface Runtime {
  get(): Container;
  reload(): Container;
}

const idParams = z.object({ id: z.string().min(1) });

export function registerRoutes(app: FastifyInstance, runtime: Runtime): void {
  const c = () => runtime.get();

  app.setErrorHandler((error: Error, _req, reply: FastifyReply) => {
    if (error instanceof ZodError)
      return reply.status(400).send({
        error: "validation",
        message: error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      });
    if (error instanceof NotFoundError)
      return reply
        .status(404)
        .send({ error: "not_found", message: error.message });
    if (error instanceof InvalidCommitUrlError)
      return reply
        .status(400)
        .send({ error: "invalid_url", message: error.message });
    if (error instanceof InvalidReviewRequestError)
      return reply
        .status(400)
        .send({ error: "invalid_request", message: error.message });
    if (error instanceof AiUnavailableError)
      return reply
        .status(409)
        .send({ error: "ai_unavailable", message: error.message });
    app.log.error(error);
    return reply
      .status(500)
      .send({ error: "internal", message: error.message });
  });

  app.get("/api/health", async () => ({ mock: c().env.USE_MOCK, ok: true }));

  // ── Configuración ──
  app.get("/api/config", async () => c().config());
  app.put("/api/config", async (req) => {
    const values = updateConfigRequestSchema.parse(req.body);
    // Un secreto vacío o enmascarado significa "no cambiar".
    for (const k of ["PR_REVIEWER_BITBUCKET_TOKEN", "COPILOT_BRIDGE_TOKEN"])
      if (!values[k] || /^•+$/.test(values[k]!)) delete values[k];
    writeEnvLocal(values);
    return runtime.reload().config();
  });
  app.post("/api/config/test", async () => c().testConnections());

  // ── Revisiones ──
  app.get("/api/reviews", async () => c().query.list());
  app.post("/api/reviews", async (req, reply) => {
    const review = c().createReview.execute(
      createReviewRequestSchema.parse(req.body),
    );
    return reply.status(202).send(c().query.toReviewDto(review));
  });
  app.get("/api/reviews/:id", async (req) =>
    c().query.summary(idParams.parse(req.params).id),
  );
  app.delete("/api/reviews/:id", async (req, reply) => {
    c().query.delete(idParams.parse(req.params).id);
    return reply.status(204).send();
  });
  app.post("/api/reviews/delete", async (req) =>
    c().query.deleteMany(deleteReviewsRequestSchema.parse(req.body)),
  );
  app.get("/api/reviews/:id/findings", async (req) => {
    const q = z
      .object({ falsePositives: z.string().optional() })
      .parse(req.query);
    return c().query.findings(
      idParams.parse(req.params).id,
      q.falsePositives === "1",
    );
  });
  app.get("/api/reviews/:id/file", async (req) => {
    const q = z.object({ path: z.string().min(1) }).parse(req.query);
    return c().query.file(idParams.parse(req.params).id, q.path);
  });
  app.post("/api/reviews/:id/publish", async (req) =>
    c().publish.execute(
      idParams.parse(req.params).id,
      publishRequestSchema.parse(req.body),
    ),
  );
  app.put("/api/reviews/:id/completed", async (req) =>
    c().query.setCompleted(
      idParams.parse(req.params).id,
      z.object({ completed: z.boolean() }).parse(req.body).completed,
    ),
  );

  app.get("/api/stats/rules", async () => c().query.ruleStats());

  // ── Hallazgos ──
  app.patch("/api/findings/:id", async (req) =>
    c().query.updateFinding(
      idParams.parse(req.params).id,
      updateFindingRequestSchema.parse(req.body),
    ),
  );
  app.post("/api/findings/:id/ai", async (req) => {
    const body = z
      .object({ instruction: z.string().max(500).optional() })
      .parse(req.body ?? {});
    return c().onDemand.execute(
      idParams.parse(req.params).id,
      body.instruction,
    );
  });

  // ── Handoff a Copilot Chat ──
  app.get("/api/reviews/:id/handoff", async (req) =>
    c().handoff.packet(idParams.parse(req.params).id),
  );
  app.post("/api/reviews/:id/handoff/import", async (req) =>
    c().handoff.import(
      idParams.parse(req.params).id,
      handoffImportRequestSchema.parse(req.body).json,
    ),
  );
  app.get("/api/reviews/:id/handoff/sample", async (req, reply) => {
    if (!c().env.USE_MOCK)
      return reply.status(404).send({
        error: "not_found",
        message: "Sólo disponible con USE_MOCK=true",
      });
    return {
      json: await c().handoff.sample(
        idParams.parse(req.params).id,
        FIXTURES_DIR,
      ),
    };
  });
}

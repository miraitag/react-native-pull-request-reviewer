/**
 * Servidor local (sólo escucha en 127.0.0.1). Hace de proxy hacia Bitbucket y
 * Copilot, corre las skills y guarda todo en SQLite. En producción local
 * (`pnpm start`) también sirve la web compilada.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { ROOT_DIR, loadEnv } from "./config/env.ts";
import { buildContainer, type Container } from "./composition-root.ts";
import { registerRoutes } from "./interface/http/routes.ts";

let container: Container = buildContainer();
const runtime = {
  get: () => container,
  reload: () => (container = buildContainer(loadEnv())),
};

const app = Fastify({
  logger: { level: container.env.LOG_LEVEL },
  disableRequestLogging: true,
});
registerRoutes(app, runtime);

const webDist = join(ROOT_DIR, "apps", "web", "dist");
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith("/api/")
      ? reply
          .status(404)
          .send({ error: "not_found", message: "Ruta no encontrada" })
      : reply.sendFile("index.html"),
  );
}

const port = container.env.SERVER_PORT;
await app.listen({ host: "127.0.0.1", port });
const e = container.env;
app.log.info(
  `Revisor RN escuchando en http://127.0.0.1:${port} · mock=${e.USE_MOCK} · AI_MODE=${e.AI_MODE} · skills=${e.skillsDir}`,
);

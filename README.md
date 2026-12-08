# Revisor RN

Plataforma **local** para revisar commits de Bitbucket Data Center contra las skills
`react-native-scotia-movil-mx-architecture-skills` y `react-native-scotia-movil-mx-code-quality-skills`
antes de publicar los comentarios. Pegas la URL de un commit, el escáner de las skills encuentra
candidatos, Copilot (opcional) los confirma y redacta el parche, tú revisas por categoría, editas y
sólo entonces se envía a Bitbucket.

```
URL del commit ─► REST API 1.0 ─► clon local en el commit ─► scan.mjs (0 tokens)
   ─► contexto mínimo ─► Copilot (puente / handoff / sin IA) ─► SQLite ─► revisión humana ─► Bitbucket
```

## Requisitos

- Node **22.13+** (usa `node:sqlite`, sin módulos nativos que compilar)
- pnpm 9+
- git (para clonar el repo revisado)
- Las skills en `../skills` (o ajusta `SKILLS_DIR`)

## Arranque rápido (modo mock, sin red)

```bash
cp .env.example .env.local     # USE_MOCK=true por defecto
pnpm install
pnpm dev                       # API en :4317, web en http://127.0.0.1:5173
```

Pulsa **Analizar commit** con cualquier URL: se usa el commit de ejemplo de `fixtures/mock-commit`
(una pantalla de recuperación con violaciones reales de ambas skills). Si las skills están en
`SKILLS_DIR`, el escáner real corre sobre el fixture; si no, se usan salidas grabadas.

Para la IA simulada en mock pon `AI_MODE=bridge` (usa `fixtures/mock-commit/ai-results.json`) o
`AI_MODE=handoff` y en la pantalla de hallazgos usa **Usar respuesta de ejemplo**.

## Con Bitbucket real

1. En `.env.local`: `USE_MOCK=false`, `BITBUCKET_BASE_URL=https://bitbucket.agile.bns`, `PR_REVIEWER_BITBUCKET_TOKEN=<HTTP access token>`.
2. Si Bitbucket usa la CA interna: `export NODE_EXTRA_CA_CERTS=/ruta/bns-root-ca.pem` antes de `pnpm dev`.
3. VPN activa. Pega la URL de un commit (`…/projects/KEY/repos/repo/commits/<hash>`, también dentro de un PR).

El token sólo lo usa el servidor local (REST y `git fetch` vía `GIT_CONFIG_*`, nunca se escribe en `.git/config`).
Todo se puede editar desde **Configuración** (escribe `.env.local` y aplica sin reiniciar).

`pnpm start` compila la web y la sirve desde el mismo servidor en http://127.0.0.1:4317.

## IA vía Copilot (`AI_MODE`)

La plataforma **no llama a ninguna API de IA externa**. Las tres opciones van detrás del mismo puerto
`AiReviewGateway`, así que se cambian por `.env`:

| Modo            | Qué hace                                                                                                                                               | Cuándo                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `deterministic` | Sin IA. Explicación y ejemplo "Correct" sacados de `rules/<id>.md`.                                                                                    | Siempre funciona; base de todo.                   |
| `handoff`       | Genera un paquete autocontenido (`.data/handoff/<id>.prompt.md`). Lo pegas en Copilot Chat y pegas su JSON en la web.                                  | Cero instalación, 100% dentro de la política.     |
| `bridge`        | La extensión `tools/vscode-bridge` expone Copilot (`vscode.lm`) en `127.0.0.1:4318`. Automático, incluye "Generar/Regenerar con Copilot" por hallazgo. | Si la política permite instalar un `.vsix` local. |

### Instalar el puente

```bash
pnpm bridge:package                       # genera tools/vscode-bridge/rn-reviewer-bridge.vsix
code --install-extension tools/vscode-bridge/rn-reviewer-bridge.vsix
```

En VS Code define `rnReviewerBridge.token` (= `COPILOT_BRIDGE_TOKEN`) y opcionalmente
`rnReviewerBridge.modelFamily`. La primera vez VS Code pide permiso para que la extensión use Copilot.
Comando útil: _Revisor RN: estado del puente_.

## Ahorro de tokens y contexto

- **El escáner hace la exploración.** El modelo nunca lee el repo: recibe sólo candidatos de `scan.mjs`.
- **Sólo reglas con hits** y un extracto compacto (resumen + Incorrect/Correct, ≤1.8k caracteres).
- **Un lote por regla**: la regla viaja una vez para todos sus candidatos.
- **±`SNIPPET_RADIUS` líneas** numeradas por candidato; con alcance _commit + firmas importadas_ se añaden
  sólo las firmas `export …` de los imports relativos, nunca los cuerpos.
- **Salida JSON estricta y corta** validada con zod; el Markdown de Bitbucket se arma en código.
- **Caché por hash(regla + fragmento)** en SQLite: el mismo código no se vuelve a pagar.
- **Bajo demanda**: "Generar con Copilot" por hallazgo; tope `MAX_CONTEXT_TOKENS` antes de llamar.
- Sólo se reportan hallazgos en archivos tocados por el commit; `inDiff` distingue líneas del commit.

## Publicación en Bitbucket

- Sólo hallazgos **aceptados** o **editados** y marcados en la pantalla de Envío. Hay **modo prueba** que muestra el payload exacto.
- Destino `auto`: el PR que contiene el commit (anclado con `diffType: COMMIT`) o, si no hay, el commit.
- Línea dentro del diff → comentario en línea; fuera del diff → comentario de archivo.
- Formato `auto`: ` ```suggestion ` en PR (botón _Aplicar_) y ` ```diff ` en commit. Un parche de varias
  líneas se manda como diff para no reemplazar de más. Verifica que tu versión de Bitbucket muestre
  sugerencias; si no, fija `BITBUCKET_SUGGESTION_FORMAT=diff`.
- Comentario de resumen opcional con la tabla por categoría.

### Comentarios en español

Las skills están en inglés y siguen siendo la fuente del análisis. El título y resumen de cada regla y las notas
de `scan.mjs` se traducen con el catálogo versionado
[`rule-translations.es.json`](apps/server/src/infrastructure/rules/rule-translations.es.json), así los comentarios
salen en español también en modo `deterministic`, sin tokens. Cada regla guarda el hash del texto en inglés:
si la skill cambia, Configuración y "Probar conexiones" avisan. Para actualizar:

```bash
pnpm translations check                 # qué falta o quedó desactualizado
pnpm translations prompt                # escribe .data/handoff/translations.prompt.md para Copilot Chat
pnpm translations apply respuesta.json  # fusiona la respuesta y recalcula los hashes
```

Con IA (`bridge`/`handoff`) el modelo también redacta título y explicación en español.

## Arquitectura

Monorepo pnpm:

```
apps/server     Fastify + node:sqlite. Clean Architecture:
                domain (modelos + puertos) → application (casos de uso) → infrastructure (adaptadores) → interface (HTTP)
                composition-root.ts elige real vs mock (USE_MOCK) y el adaptador de IA (AI_MODE)
apps/web        React + Vite + TS. Clean + MVVM con las mismas convenciones de las skills:
                domain/ (modelos, gateways) · data/ (gateway-impl, mappers) · presentation/screens/<pantalla>/
                {<pantalla>.screen.tsx, <pantalla>.view-model.ts, model/*.ui-model.ts, mapper/*.mapper.ts, components/}
packages/shared Contrato HTTP (zod), categorías de las skills, parser de URL, builder del Markdown (lo usan web y server)
tools/vscode-bridge  Extensión puente de Copilot
fixtures/mock-commit Commit de ejemplo: repo, salidas del escáner y respuestas de IA
```

Pantallas: **Nueva revisión** (URL + progreso por pasos) · **Resumen** (KPIs y hallazgos por categoría,
clic para ir a la categoría) · **Hallazgos** (vista de código con resaltado, tarjeta en línea, parche,
vista Bitbucket, edición Markdown, atajos J/K/A/E/D) · **Envío** · **Configuración**. Tema claro/oscuro.

## Scripts

| Comando                                    |                                                        |
| ------------------------------------------ | ------------------------------------------------------ |
| `pnpm dev`                                 | API + web con recarga                                  |
| `pnpm start`                               | Compila la web y la sirve desde la API                 |
| `pnpm typecheck`                           | Typecheck de todo el monorepo                          |
| `pnpm translations <check\|prompt\|apply>` | Mantiene las traducciones al español de reglas y notas |
| `pnpm bridge:package`                      | Empaqueta la extensión puente                          |

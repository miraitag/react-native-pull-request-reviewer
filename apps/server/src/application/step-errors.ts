/**
 * Traduce mensajes de error técnicos a una pista accionable según la etapa.
 * El mensaje original se conserva en el registro de la etapa.
 */
import type { ReviewStepDto } from "@rnr/shared";

const RULES: { hint: string; steps?: ReviewStepDto["id"][]; when: RegExp }[] = [
  {
    when: /\b401\b|Falta PR_REVIEWER_BITBUCKET_TOKEN/,
    hint: "El token fue rechazado. Revisa PR_REVIEWER_BITBUCKET_TOKEN en .env.local (que no haya expirado ni tenga espacios) y que no lo sobrescriba una variable de la terminal (Configuración la marca).",
  },
  {
    when: /\b403\b/,
    hint: "El token es válido pero no tiene permiso: necesita lectura de proyecto/repositorio (y escritura para publicar comentarios).",
  },
  {
    when: /\b404\b/,
    hint: "Bitbucket no encontró el recurso: verifica proyecto, repositorio y hash del commit en la URL.",
  },
  {
    when: /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/,
    hint: "Certificado interno no reconocido: usa BITBUCKET_ALLOW_INSECURE_TLS=true (sólo intranet) o exporta NODE_EXTRA_CA_CERTS.",
  },
  {
    when: /ENOTFOUND|ECONNREFUSED|EHOSTUNREACH|ECONNRESET|VPN/,
    hint: "No hay conexión con Bitbucket: confirma la VPN y BITBUCKET_BASE_URL.",
  },
  {
    when: /Authentication failed|could not read Username|HTTP Basic: Access denied|returned error: 401/,
    steps: ["sync"],
    hint: "git no pudo autenticarse: el token debe permitir clonar (permiso de lectura de repositorio).",
  },
  {
    when: /not our ref|unadvertised object|couldn't find remote ref/,
    steps: ["sync"],
    hint: "El servidor no entregó ese commit: puede estar en una rama borrada o en un fork. Revisa la URL.",
  },
  {
    when: /SSL certificate problem/,
    steps: ["sync"],
    hint: "git rechaza el certificado interno: configura git con http.sslCAInfo o http.sslVerify=false para ese host.",
  },
  {
    when: /No se encontró .*scan\.mjs|Revisa SKILLS_DIR|No se encontraron las reglas/,
    hint: "Ajusta SKILLS_DIR en Configuración: debe apuntar a la carpeta que contiene skills/<skill>/scripts/scan.mjs (p. ej. ~/.copilot).",
  },
  {
    when: /timed out|ETIMEDOUT|SIGTERM|killed/i,
    hint: "La operación excedió el tiempo límite. Reintenta; si se repite, revisa la red o el tamaño del repositorio.",
  },
  {
    when: /ENOSPC/,
    hint: "Sin espacio en disco para el clon: libera espacio o cambia WORKSPACE_DIR.",
  },
  {
    when: /puente|bridge|4318|COPILOT_BRIDGE/i,
    steps: ["ai"],
    hint: "El puente de Copilot no responde: abre VS Code con la extensión rn-reviewer-bridge activa y revisa COPILOT_BRIDGE_URL/TOKEN.",
  },
  {
    when: /JSON/,
    steps: ["ai"],
    hint: "Copilot devolvió una respuesta que no es JSON válido. Regenera la sugerencia o usa el modo handoff.",
  },
  {
    when: /SQLITE|database/i,
    steps: ["save"],
    hint: "No se pudo escribir en la base local: revisa DB_PATH y permisos de la carpeta .data.",
  },
];

export function errorHint(
  step: ReviewStepDto["id"],
  message: string,
): string | null {
  return (
    RULES.find(
      (r) => (!r.steps || r.steps.includes(step)) && r.when.test(message),
    )?.hint ?? null
  );
}

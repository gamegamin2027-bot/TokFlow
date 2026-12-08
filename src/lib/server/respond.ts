import type { NextResponse } from "next/server";
import { ApiError, errorResponse } from "../errors";
import { recordIncident } from "./incidents";

/**
 * Réponse d'erreur de l'API, avec inscription au journal des incidents.
 * Séparé de `errors.ts` à dessein : ce dernier est aussi utilisé par le navigateur,
 * qui ne doit jamais embarquer l'accès à PostgreSQL.
 */
const RECORDED: ReadonlySet<string> = new Set([
  "CONVERSION_FAILED",
  "AUDIO_EXTRACTION_FAILED",
  "UPSTREAM_ERROR",
  "TIMEOUT",
  "BUSY",
  "INTERNAL",
  "DB_UNAVAILABLE",
  "EMAIL_FAILED",
  "BLOCKED_TEMPORARY",
]);

export function respond(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    if (RECORDED.has(err.code)) {
      void recordIncident({ kind: "api", code: err.code, message: err.message, context: { status: err.status } });
    }
  } else {
    void recordIncident({ kind: "api", code: "INTERNAL", message: String((err as Error)?.message ?? err) });
  }
  return errorResponse(err);
}

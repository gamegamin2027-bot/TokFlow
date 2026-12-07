import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { config } from "../config";
import { ApiError } from "../errors";

/**
 * Emplacements de traitement réservés, avec leur date de réservation. Une salle
 * d'attente sans date ne se libère jamais si un client coupe sa connexion au mauvais
 * moment : c'est arrivé en production, et plus aucun téléchargement ne partait.
 */
const holds = new Map<number, number>();
let sequence = 0;

/** Aucun traitement ne dure plus longtemps : au-delà, l'emplacement est libéré d'office. */
const MAX_HOLD_MS = 6 * 60_000;

function pruneStaleHolds(): void {
  const now = Date.now();
  for (const [id, at] of holds) {
    if (now - at > MAX_HOLD_MS) {
      holds.delete(id);
      console.warn("[tokflow] emplacement de traitement bloqué depuis trop longtemps : libéré");
    }
  }
}

/** Réserve un emplacement de traitement ; lève BUSY si la capacité est atteinte. */
export function acquireJob(): () => void {
  pruneStaleHolds();
  if (holds.size >= config.maxConcurrentJobs) throw new ApiError("BUSY", undefined, { "Retry-After": "10" });
  const id = (sequence += 1);
  holds.set(id, Date.now());
  return () => {
    holds.delete(id);
  };
}

/** Nombre de traitements en cours, pour le diagnostic. */
export function activeJobs(): number {
  pruneStaleHolds();
  return holds.size;
}

export async function createWorkDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "tokflow-"));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }).catch(() => undefined) };
}

/**
 * Diffuse un fichier en téléchargement puis exécute `onDone`
 * (nettoyage) une fois le flux terminé ou interrompu.
 */
export async function fileDownloadResponse(path: string, fileName: string, contentType: string, onDone: () => void): Promise<Response> {
  const { size } = await stat(path);
  const stream = createReadStream(path);
  let done = false;
  const finish = () => {
    if (!done) {
      done = true;
      onDone();
    }
  };
  stream.on("close", finish);
  stream.on("error", finish);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(size),
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

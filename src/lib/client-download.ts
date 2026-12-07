import { insideApp, saveThroughApp } from "./app-bridge";
import type { ApiErrorBody } from "./types";

export type DownloadPhase = { state: "preparing" } | { state: "downloading"; received: number; total: number } | { state: "saved"; fileName: string; size: number };

export class DownloadError extends Error {
  constructor(message: string, readonly code: string, readonly retryAfter?: number) {
    super(message);
  }
}

/**
 * Lance un traitement serveur, suit la progression du transfert puis
 * enregistre le fichier sur l'appareil.
 */
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(Object.assign(new Error("interrompu"), { name: "AbortError" }));
    }, { once: true });
  });

/** « Occupé » n'est pas un échec : le serveur traite déjà d'autres fichiers, on repatiente. */
const BUSY_RETRIES = 3;
const BUSY_PAUSE_MS = 4000;

export async function requestFile(input: string, init: RequestInit, onPhase: (p: DownloadPhase) => void, signal: AbortSignal): Promise<void> {
  onPhase({ state: "preparing" });
  let res: Response;
  for (let attempt = 0; ; attempt += 1) {
    try {
      res = await fetch(input, { ...init, signal });
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      throw new DownloadError("Connexion au serveur impossible. Vérifiez votre réseau et réessayez.", "NETWORK");
    }
    if (res.status !== 503 || attempt >= BUSY_RETRIES) break;
    const body = (await res.clone().json().catch(() => null)) as ApiErrorBody | null;
    if (body?.error?.code !== "BUSY") break;
    // Le bouton reste actif : la personne voit que ça patiente, pas que ça a raté.
    await wait(BUSY_PAUSE_MS, signal);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    const retryAfter = Number(
      (body?.error as { retryAfter?: number } | undefined)?.retryAfter ?? res.headers.get("retry-after") ?? 0,
    );
    throw new DownloadError(
      body?.error?.message ?? `Le serveur a répondu avec une erreur (${res.status}).`,
      body?.error?.code ?? "HTTP",
      Number.isFinite(retryAfter) && retryAfter > 0 ? Math.round(retryAfter) : undefined,
    );
  }

  const total = Number(res.headers.get("content-length") ?? 0);
  const fileName = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "tokflow";
  const type = res.headers.get("content-type") ?? "application/octet-stream";

  const chunks: BlobPart[] = [];
  let received = 0;
  const reader = res.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onPhase({ state: "downloading", received, total });
  }

  if (insideApp()) {
    try {
      await saveThroughApp(new Blob(chunks, { type }), fileName, signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      throw new DownloadError("L'application n'a pas pu enregistrer le fichier.", "SAVE_FAILED");
    }
    onPhase({ state: "saved", fileName, size: received });
    return;
  }

  const href = URL.createObjectURL(new Blob(chunks, { type }));
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
  onPhase({ state: "saved", fileName, size: received });
}

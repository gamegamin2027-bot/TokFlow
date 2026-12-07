import { ApiError } from "./errors";

/**
 * Limiteur à fenêtre fixe, en mémoire. Suffisant pour une instance unique
 * (Render). Pour plusieurs instances, remplacer par Redis derrière la même API.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * Identifie le visiteur par son appareil (cookie posé par le middleware) et non par sa
 * seule adresse IP : sur un réseau mobile, des dizaines de personnes partagent la même
 * adresse et se bloquaient mutuellement.
 */
export function visitorKey(req: Request): string {
  const cookie = req.headers.get("cookie") ?? "";
  const id = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("tf_v="))?.slice(5);
  if (id && /^[\w-]{8,64}$/.test(id)) return `v:${id}`;
  return `ip:${clientIp(req)}`;
}

export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): void {
  if (buckets.size > 10_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (bucket.count >= limit) {
    const retry = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    throw new ApiError("RATE_LIMITED", undefined, { "Retry-After": String(retry) });
  }
  bucket.count += 1;
}

export function resetRateLimits(): void {
  buckets.clear();
}

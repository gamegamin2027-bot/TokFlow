import { config } from "./config";
import { ApiError } from "./errors";
import { clientIp, visitorKey } from "./rate-limit";
import { databaseConfigured } from "./server/db";
import { query } from "./server/db";

/**
 * Protection anti-abus des téléchargements.
 *
 * Principe : on compte les téléchargements par appareil (cookie), pas par adresse IP,
 * car des dizaines de personnes partagent la même adresse sur un réseau mobile. Quand un
 * appareil dépasse le quota, il est suspendu un moment — et la suspension s'allonge à
 * chaque récidive (15 min, 1 h, 4 h, 6 h). Le message dit toujours la vraie raison et
 * l'heure exacte du prochain essai possible.
 */
type Window = { count: number; resetAt: number };
type Record_ = { strikes: number; lastStrikeAt: number; blockedUntil: number };

const windows = new Map<string, Window>();
const records = new Map<string, Record_>();

const minutes = (n: number) => n * 60_000;

/** Durée lisible en français, sans chiffres après la virgule. */
function humanDuration(ms: number): string {
  const total = Math.max(1, Math.round(ms / 60_000));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

function pauseFor(strikes: number): number {
  const first = minutes(config.abuse.firstPauseMinutes);
  const cap = minutes(config.abuse.maxPauseMinutes);
  return Math.min(cap, first * 4 ** Math.max(0, strikes - 1));
}

function blockedError(record: Record_, now: number): ApiError {
  const remaining = Math.max(1000, record.blockedUntil - now);
  const err = new ApiError(
    "BLOCKED_TEMPORARY",
    `Trop de téléchargements en peu de temps depuis cet appareil : ${config.abuse.downloadsPerWindow} en ${config.abuse.windowMinutes} minutes. ` +
      `Pour éviter la surcharge du service, l'accès est suspendu pendant ${humanDuration(remaining)}. ` +
      "Vous pourrez réessayer ensuite, le quota repart à zéro.",
    { "Retry-After": String(Math.ceil(remaining / 1000)) },
  );
  err.retryAfter = Math.ceil(remaining / 1000);
  return err;
}

/** Nombre de visiteurs actuellement suspendus, pour le diagnostic. */
export function blockedVisitors(now = Date.now()): number {
  let n = 0;
  for (const record of records.values()) if (record.blockedUntil > now) n += 1;
  return n;
}

/** État d'un visiteur, sans le bloquer (utilisé par les tests et la santé du service). */
export function visitorState(req: Request, now = Date.now()) {
  const record = records.get(visitorKey(req));
  const window = windows.get(visitorKey(req));
  return {
    blocked: !!record && record.blockedUntil > now,
    retryAfterSeconds: record && record.blockedUntil > now ? Math.ceil((record.blockedUntil - now) / 1000) : 0,
    usedInWindow: window && window.resetAt > now ? window.count : 0,
    limit: config.abuse.downloadsPerWindow,
  };
}

/**
 * Compte un téléchargement et lève une erreur explicite si l'appareil est suspendu.
 * À appeler juste avant de lancer un traitement.
 */
export async function guardDownload(req: Request, now = Date.now()): Promise<void> {
  const key = visitorKey(req);
  const ipKey = `ip-limit:${clientIp(req)}`;
  await hydrate(key, now);

  const record = records.get(key);
  if (record && record.blockedUntil > now) throw blockedError(record, now);
  // Une période calme efface les récidives : un visiteur de bonne foi n'est pas puni à vie.
  if (record && now - record.lastStrikeAt > minutes(config.abuse.strikeDecayHours * 60)) {
    record.strikes = 0;
  }

  const span = minutes(config.abuse.windowMinutes);
  for (const [k, w] of windows) {
    if (w.resetAt <= now) windows.delete(k);
  }
  if (records.size > 20_000) {
    for (const [k, r] of records) if (r.blockedUntil <= now) records.delete(k);
  }

  const bucket = windows.get(key);
  if (!bucket || bucket.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + span });
    // Le plafond par adresse IP ne sert qu'aux robots qui effacent leurs cookies.
    const ipBucket = windows.get(ipKey);
    if (!ipBucket || ipBucket.resetAt <= now) windows.set(ipKey, { count: 1, resetAt: now + span });
    else ipBucket.count += 1;
    persist(key, now);
    return;
  }

  bucket.count += 1;
  const ipBucket = windows.get(ipKey) ?? { count: 0, resetAt: now + span };
  if (ipBucket.resetAt <= now) {
    windows.set(ipKey, { count: 1, resetAt: now + span });
  } else {
    ipBucket.count += 1;
  }

  const perIpCeiling = config.abuse.downloadsPerWindow * 10;
  const overDevice = bucket.count > config.abuse.downloadsPerWindow;
  const overIp = ipBucket.count > perIpCeiling;
  if (!overDevice && !overIp) return;

  const current = record ?? { strikes: 0, lastStrikeAt: 0, blockedUntil: 0 };
  current.strikes += 1;
  current.lastStrikeAt = now;
  current.blockedUntil = now + pauseFor(current.strikes);
  records.set(key, current);
  windows.delete(key);
  persist(key, now);
  console.warn(
    `[tokflow] appareil suspendu ${humanDuration(current.blockedUntil - now)} (récidive n°${current.strikes}, ${bucket.count} téléchargements en ${config.abuse.windowMinutes} min${overIp ? ", plafond réseau atteint" : ""})`,
  );
  throw blockedError(current, now);
}

/**
 * Les suspensions sont aussi écrites en base : un redéploiement ne doit pas effacer
 * la sanction d'un appareil qui vient d'abuser. La mémoire reste le chemin rapide,
 * la base sert de mémoire longue (lecture à la première visite de l'appareil).
 */
async function hydrate(key: string, now: number): Promise<void> {
  if (records.has(key) || !databaseConfigured()) return;
  try {
    const rows = await query<{ count: number; window_start: Date | string; strikes: number; blocked_until: Date | string | null }>(
      "SELECT count, window_start, strikes, blocked_until FROM abuse_state WHERE key = $1",
      [key],
    );
    const row = rows[0];
    if (!row) return;
    records.set(key, {
      strikes: Number(row.strikes ?? 0),
      lastStrikeAt: Number(new Date(row.window_start).getTime() || 0),
      blockedUntil: row.blocked_until ? new Date(row.blocked_until).getTime() : 0,
    });
    const start = new Date(row.window_start).getTime();
    if (start + minutes(config.abuse.windowMinutes) > now) {
      windows.set(key, { count: Number(row.count ?? 0), resetAt: start + minutes(config.abuse.windowMinutes) });
    }
    void now;
  } catch {
    /* base indisponible : la mémoire suffit */
  }
}

function persist(key: string, now: number): void {
  if (!databaseConfigured()) return;
  const record = records.get(key);
  const window = windows.get(key);
  const start = new Date(window ? window.resetAt - minutes(config.abuse.windowMinutes) : now).toISOString();
  void query(
    `INSERT INTO abuse_state (key, count, window_start, strikes, blocked_until, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (key) DO UPDATE SET count = $2, window_start = $3, strikes = $4, blocked_until = $5, updated_at = now()`,
    [key, window?.count ?? 0, start, record?.strikes ?? 0, record && record.blockedUntil > now ? new Date(record.blockedUntil).toISOString() : null],
  ).catch(() => undefined);
}

/** Remise à zéro (tests). */
export function resetGuard(): void {
  windows.clear();
  records.clear();
}

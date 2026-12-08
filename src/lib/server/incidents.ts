import { query } from "./db";

/**
 * Journal des incidents : les échecs réels du service, conservés en base.
 * Render ne garde pas les journaux d'exécution ; sans ce journal, personne ne peut
 * dire après coup pourquoi une conversion a échoué.
 *
 * Règles :
 * - un même code n'est enregistré qu'une fois par minute (pas de doublon en rafale) ;
 * - rien n'est jamais bloquant : une base indisponible ne casse pas la requête ;
 * - les lignes de plus de 30 jours sont effacées au passage.
 */
export type Incident = {
  id: number;
  kind: string;
  code: string;
  message: string;
  context: string;
  createdAt: string;
};

type Row = { id: number; kind: string; code: string; message: string; context: string; created_at: Date | string };

const iso = (v: Date | string) => new Date(v).toISOString();
const toIncident = (r: Row): Incident => ({ id: r.id, kind: r.kind, code: r.code, message: r.message, context: r.context, createdAt: iso(r.created_at) });

/** Seuil d'alerte : au-delà, l'incident est signalé comme alarmant dans l'espace fondateur. */
export const ALERT_THRESHOLD = 10;
const ALERT_WINDOW_MINUTES = 60;

let lastPrune = 0;

export async function recordIncident(input: { kind: string; code: string; message: string; context?: Record<string, unknown> }): Promise<void> {
  try {
    const recent = await query<{ n: string | number }>(
      "SELECT COUNT(*)::int AS n FROM incidents WHERE code = $1 AND created_at > now() - interval '60 seconds'",
      [input.code],
    );
    if (Number(recent[0]?.n ?? 0) > 0) return;

    await query("INSERT INTO incidents (kind, code, message, context) VALUES ($1, $2, $3, $4)", [
      input.kind.slice(0, 40),
      input.code.slice(0, 60),
      input.message.slice(0, 400),
      JSON.stringify(input.context ?? {}).slice(0, 800),
    ]);

    // Nettoyage léger, au plus une fois par heure.
    if (Date.now() - lastPrune > 3_600_000) {
      lastPrune = Date.now();
      await query("DELETE FROM incidents WHERE created_at < now() - interval '30 days'");
    }
  } catch (e) {
    console.error("[tokflow] journal des incidents indisponible:", (e as Error).message);
  }
}

export async function listIncidents(limit = 100): Promise<Incident[]> {
  const rows = await query<Row>("SELECT id, kind, code, message, context, created_at FROM incidents ORDER BY id DESC LIMIT $1", [Math.min(Math.max(limit, 1), 500)]);
  return rows.map(toIncident);
}

export type IncidentSummary = {
  total: number;
  windowMinutes: number;
  byCode: { code: string; count: number; lastAt: string }[];
  alarming: boolean;
};

/** Bilan de la dernière heure : c'est lui qui déclenche l'alerte affichée au fondateur. */
export async function incidentSummary(windowMinutes = ALERT_WINDOW_MINUTES): Promise<IncidentSummary> {
  const rows = await query<{ code: string; n: string | number; last_at: Date | string }>(
    `SELECT code, COUNT(*)::int AS n, MAX(created_at) AS last_at
       FROM incidents
      WHERE created_at > now() - ($1 || ' minutes')::interval
      GROUP BY code
      ORDER BY n DESC`,
    [String(windowMinutes)],
  );
  const byCode = rows.map((r) => ({ code: r.code, count: Number(r.n), lastAt: iso(r.last_at) }));
  const total = byCode.reduce((sum, r) => sum + r.count, 0);
  return { total, windowMinutes, byCode, alarming: byCode.some((r) => r.count >= ALERT_THRESHOLD) };
}

export async function clearIncidents(): Promise<void> {
  await query("DELETE FROM incidents");
}

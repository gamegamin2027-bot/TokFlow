import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { currentFounder } from "@/lib/server/auth";
import { databaseConfigured } from "@/lib/server/db";
import { ALERT_THRESHOLD, incidentSummary, listIncidents, type Incident, type IncidentSummary } from "@/lib/server/incidents";
import { DatabaseMissing } from "../database-missing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Santé du service", robots: { index: false, follow: false } };

const quand = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * Journal des incidents : la seule trace durable des échecs du service
 * (Render ne conserve pas les journaux d'exécution).
 */
export default async function HealthPage() {
  if (!databaseConfigured()) return <DatabaseMissing />;
  const email = await currentFounder();
  if (!email) redirect("/fondateur/connexion");

  let incidents: Incident[] = [];
  let summary: IncidentSummary = { total: 0, windowMinutes: 60, byCode: [], alarming: false };
  let broken = false;
  try {
    [incidents, summary] = await Promise.all([listIncidents(100), incidentSummary(60)]);
  } catch {
    broken = true;
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/fondateur" className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Centre de support
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">Santé du service</h1>
      <p className="mt-1 text-sm text-muted">
        Les {summary.windowMinutes} dernières minutes et les cent derniers incidents enregistrés. Rien de personnel n&apos;y figure : ni adresse IP, ni lien complet.
      </p>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Incidents sur une heure</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-ink" data-testid="incidents-hour">
              {summary.total}
            </p>
          </div>
          <p
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ${summary.alarming ? "bg-danger/10 text-danger" : "bg-brand-soft text-brand-dark"}`}
            data-testid="incidents-state"
          >
            {summary.alarming ? <AlertTriangle className="h-4 w-4" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
            {summary.alarming ? `Alerte : au moins ${ALERT_THRESHOLD} échecs du même type` : "Aucune alerte"}
          </p>
        </div>

        {summary.byCode.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {summary.byCode.map((c) => (
              <li key={c.code} className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs text-ink">
                <span className="font-medium">{c.code}</span> · {c.count}
              </li>
            ))}
          </ul>
        )}
      </section>

      {broken && <p className="mt-4 text-sm text-danger">Le journal n&apos;a pas pu être lu : la base de données ne répond pas.</p>}

      <section className="mt-6">
        <h2 className="text-lg font-semibold tracking-tight text-ink">Derniers incidents</h2>
        {incidents.length === 0 ? (
          <p className="mt-2 rounded-xl border border-line bg-surface p-4 text-sm text-muted" data-testid="incidents-empty">
            Aucun incident enregistré. C&apos;est le signe que tout se passe bien.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {incidents.map((i) => (
              <li key={i.id} className="flex flex-col gap-1 px-4 py-3" data-testid="incident">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{i.code}</span>
                  <span className="text-xs tabular-nums text-muted">{quand(i.createdAt)}</span>
                </div>
                <p className="text-sm text-muted">{i.message}</p>
                {i.context && i.context !== "{}" && <p className="font-mono text-[11px] break-all text-muted/80">{i.context}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

import { NextResponse } from "next/server";
import { activeJobs } from "@/lib/media/jobs";
import { blockedVisitors } from "@/lib/guard";
import { incidentSummary } from "@/lib/server/incidents";
import { config, linkDownloadEnabled } from "@/lib/config";
import { linkEngineVersion, networkMode } from "@/lib/media/link-engine";
import { founderExists } from "@/lib/server/auth";
import { databaseConfigured } from "@/lib/server/db";
import { emailStatus } from "@/lib/server/email";

export const dynamic = "force-dynamic";

/** Bilan des incidents, sans jamais faire échouer la santé du service. */
async function incidentState() {
  if (!databaseConfigured()) return {};
  try {
    const s = await incidentSummary(60);
    return { incidentsLastHour: s.total, incidentsAlarming: s.alarming };
  } catch {
    return {};
  }
}

/** État de la base, sans aucune donnée : "missing" (DATABASE_URL absente), "ok" ou "unreachable". */
async function databaseState() {
  if (!databaseConfigured()) return { database: "missing", founder: null };
  try {
    return { database: "ok", founder: (await founderExists()) ? "created" : "pending" };
  } catch {
    return { database: "unreachable", founder: null };
  }
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "tokflow",
      linkEngine: config.linkEngine,
      linkEngineVersion: linkDownloadEnabled() ? await linkEngineVersion() : null,
      proxy: networkMode() === "proxy" ? "configured" : networkMode() === "tor" ? "tor" : "none",
      ...(await databaseState()),
      email: emailStatus().configured ? "configured" : "missing",
      jobs: activeJobs(),
      jobLimit: config.maxConcurrentJobs,
      blocked: blockedVisitors(),
      // Bilan des échecs de la dernière heure, quand la base répond.
      ...(await incidentState()),
      uptime: Math.round(process.uptime()),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

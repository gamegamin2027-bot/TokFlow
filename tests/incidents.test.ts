import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Base PostgreSQL embarquée, dans un dossier propre à ce fichier de test.
const dir = mkdtempSync(join(tmpdir(), "tf-incidents-"));
Object.assign(process.env, { DATA_DIR: dir, NODE_ENV: "production", ALLOW_EMBEDDED_DB: "1" });
delete process.env.DATABASE_URL;

type Mod = typeof import("@/lib/server/incidents") & { __query?: unknown };
let mod: Mod;
let query: (sql: string, params?: unknown[]) => Promise<unknown[]>;

beforeAll(async () => {
  mod = (await import("@/lib/server/incidents")) as Mod;
  query = (await import("@/lib/server/db")).query as typeof query;
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("journal des incidents", () => {
  it("enregistre un incident et le relit", async () => {
    await mod.clearIncidents();
    await mod.recordIncident({ kind: "api", code: "CONVERSION_FAILED", message: "La conversion a échoué.", context: { format: "mp3" } });
    const list = await mod.listIncidents(10);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "api", code: "CONVERSION_FAILED" });
    expect(list[0].context).toContain("mp3");
    expect(new Date(list[0].createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("n'écrit pas deux fois le même code dans la même minute", async () => {
    await mod.clearIncidents();
    for (let i = 0; i < 5; i += 1) await mod.recordIncident({ kind: "api", code: "TIMEOUT", message: "Trop long." });
    expect(await mod.listIncidents(10)).toHaveLength(1);
  });

  it("signale une alerte au-delà du seuil", async () => {
    await mod.clearIncidents();
    for (let i = 0; i < mod.ALERT_THRESHOLD; i += 1) {
      await query("INSERT INTO incidents (kind, code, message) VALUES ($1, $2, $3)", ["api", "CONVERSION_FAILED", "échec"]);
    }
    const summary = await mod.incidentSummary(60);
    expect(summary.total).toBe(mod.ALERT_THRESHOLD);
    expect(summary.byCode[0]).toMatchObject({ code: "CONVERSION_FAILED", count: mod.ALERT_THRESHOLD });
    expect(summary.alarming).toBe(true);
  });

  it("reste calme sous le seuil", async () => {
    await mod.clearIncidents();
    await mod.recordIncident({ kind: "api", code: "UPSTREAM_ERROR", message: "TikTok muet." });
    const summary = await mod.incidentSummary(60);
    expect(summary.total).toBe(1);
    expect(summary.alarming).toBe(false);
  });
});

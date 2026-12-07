import { afterEach, describe, expect, it, vi } from "vitest";
import { blockedVisitors, guardDownload, resetGuard, visitorState } from "@/lib/guard";
import { config } from "@/lib/config";

const device = (id: string, ip = "203.0.113.9") =>
  new Request("https://tokflow.test/api/download", { headers: { cookie: `tf_v=${id}`, "x-forwarded-for": ip } });

afterEach(() => {
  resetGuard();
  vi.useRealTimers();
});

describe("protection anti-abus", () => {
  it("laisse passer le quota normal, puis suspend avec la vraie raison", () => {
    const req = device("11111111-2222-3333-4444-555555555555");
    for (let i = 0; i < config.abuse.downloadsPerWindow; i += 1) guardDownload(req);
    let error: unknown;
    try {
      guardDownload(req);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: "BLOCKED_TEMPORARY" });
    const apiError = error as { message: string; retryAfter?: number; headers?: Record<string, string> };
    expect(apiError.message).toContain(`${config.abuse.downloadsPerWindow} en ${config.abuse.windowMinutes} minutes`);
    expect(apiError.message).toContain("suspendu");
    expect(apiError.retryAfter).toBe(config.abuse.firstPauseMinutes * 60);
    expect(apiError.headers?.["Retry-After"]).toBe(String(config.abuse.firstPauseMinutes * 60));
    expect(visitorState(req).blocked).toBe(true);
  });

  it("ne punit pas les autres appareils derrière la même adresse IP", () => {
    // Cas réel : plusieurs personnes sur le même réseau mobile partagent une IP.
    const shared = "198.51.100.7";
    const heavy = device("aaaaaaaa-1111-2222-3333-444444444444", shared);
    for (let i = 0; i < config.abuse.downloadsPerWindow; i += 1) guardDownload(heavy);
    expect(() => guardDownload(heavy)).toThrow();
    const neighbour = device("bbbbbbbb-1111-2222-3333-444444444444", shared);
    expect(() => guardDownload(neighbour)).not.toThrow();
  });

  it("allonge la suspension en cas de récidive, puis remet le quota à zéro", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T20:00:00Z"));
    const req = device("cccccccc-1111-2222-3333-444444444444");
    for (let i = 0; i < config.abuse.downloadsPerWindow; i += 1) guardDownload(req);
    expect(() => guardDownload(req)).toThrow();
    // La suspension expire : le quota repart, mais la récidive suivante est plus longue.
    vi.setSystemTime(new Date("2026-12-07T20:20:00Z"));
    for (let i = 0; i < config.abuse.downloadsPerWindow; i += 1) guardDownload(req);
    let second: { retryAfter?: number } | undefined;
    try {
      guardDownload(req);
    } catch (e) {
      second = e as { retryAfter?: number };
    }
    expect(second?.retryAfter).toBe(config.abuse.firstPauseMinutes * 4 * 60);
    expect(blockedVisitors(Date.now())).toBe(1);
  });

  it("garde une trace de l'usage courant, sans bloquer", () => {
    const req = device("dddddddd-1111-2222-3333-444444444444");
    guardDownload(req);
    guardDownload(req);
    expect(visitorState(req)).toMatchObject({ blocked: false, usedInWindow: 2, limit: config.abuse.downloadsPerWindow });
  });
});

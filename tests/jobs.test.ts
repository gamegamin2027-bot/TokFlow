import { afterEach, describe, expect, it, vi } from "vitest";
import { acquireJob, activeJobs } from "@/lib/media/jobs";
import { config } from "@/lib/config";

describe("emplacements de traitement", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("refuse au-delà de la capacité puis libère à la fin", () => {
    const releases = Array.from({ length: config.maxConcurrentJobs }, () => acquireJob());
    expect(activeJobs()).toBe(config.maxConcurrentJobs);
    expect(() => acquireJob()).toThrowError(expect.objectContaining({ code: "BUSY" }));
    releases.forEach((r) => r());
    expect(activeJobs()).toBe(0);
    acquireJob()();
  });

  it("libère une place si un client disparaît sans rendre la sienne", () => {
    // Panne constatée en production : plus aucun téléchargement ne partait (BUSY sans fin).
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T20:00:00Z"));
    for (let i = 0; i < config.maxConcurrentJobs; i += 1) acquireJob();
    expect(() => acquireJob()).toThrow();
    vi.setSystemTime(new Date("2026-11-18T20:07:00Z"));
    expect(activeJobs()).toBe(0);
    const release = acquireJob();
    expect(activeJobs()).toBe(1);
    release();
  });

  it("ne libère pas une place encore jeune", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T20:00:00Z"));
    const release = acquireJob();
    vi.setSystemTime(new Date("2026-11-18T20:04:00Z"));
    expect(activeJobs()).toBe(1);
    release();
  });
});

import type { MetadataRoute } from "next";

/** Adresse publique du site, utilisée pour le plan et les fichiers de référencement. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://tokflow-veo.onrender.com").replace(/\/$/, "");
}

/**
 * Plan du site : les pages réellement accessibles. Les langues ne changent pas
 * l'adresse (elles vivent dans un cookie), il n'y a donc qu'une seule version par page.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const lastModified = new Date();
  return [
    { url: `${base}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/a-propos`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/assistance`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/conditions`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/confidentialite`, lastModified, changeFrequency: "yearly", priority: 0.3 },
  ];
}

import type { MetadataRoute } from "next";
import { siteUrl } from "./sitemap";

/** Robots : tout est public sauf l'espace fondateur et les traitements en cours. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/fondateur", "/api/"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

import { NextResponse } from "next/server";
import { config, linkDownloadEnabled } from "@/lib/config";
import { ApiError } from "@/lib/errors";
import { respond } from "@/lib/server/respond";
import { fetchLinkMetadata, type LinkMetadata } from "@/lib/media/link-engine";
import { checkRateLimit, visitorKey } from "@/lib/rate-limit";
import { fetchOEmbed, type OEmbedInfo } from "@/lib/tiktok/oembed";
import { extractTikTokLink, isAllowedThumbnailUrl, parseTikTokUrl, resolveTikTokLink } from "@/lib/tiktok/url";
import type { AnalyzeResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let refused: unknown;
  try {
    checkRateLimit(`resolve:${visitorKey(req)}`, config.rateLimit.analyzePerMinute, 60_000);

    const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
    if (!body) throw new ApiError("INVALID_REQUEST");
    refused = body.url;
    const link = await resolveTikTokLink(parseTikTokUrl(body.url));

    const [oembed, meta] = await Promise.allSettled([
      fetchOEmbed(link.url),
      linkDownloadEnabled() ? fetchLinkMetadata(link.url) : Promise.resolve(null),
    ]);

    // Une vidéo privée ou supprimée est une erreur franche, jamais un aperçu vide.
    for (const r of [meta, oembed]) {
      if (r.status === "rejected" && r.reason instanceof ApiError && ["NOT_FOUND", "VIDEO_DELETED", "VIDEO_PRIVATE"].includes(r.reason.code)) throw r.reason;
    }
    if (oembed.status === "rejected" && meta.status === "rejected") throw oembed.reason;

    const o: Partial<OEmbedInfo> = oembed.status === "fulfilled" ? oembed.value : {};
    const m: LinkMetadata | null = meta.status === "fulfilled" ? meta.value : null;

    // Raison et code : le navigateur traduit le code, le texte français sert de secours.
    let linkUnavailableCode: string | undefined;
    let linkUnavailableReason: string | undefined;
    let retryable = false;
    if (!linkDownloadEnabled()) {
      linkUnavailableCode = "disabled";
      linkUnavailableReason = "Le téléchargement par lien n'est pas activé sur cette instance.";
    } else if (!m) {
      const cause = meta.status === "rejected" && meta.reason instanceof ApiError ? meta.reason : null;
      if (!cause || cause.code === "UPSTREAM_ERROR" || cause.code === "TIMEOUT") {
        linkUnavailableCode = "stream_unavailable";
        linkUnavailableReason = "TikTok n'a pas livré le flux de cette vidéo à l'instant. C'est presque toujours passager : réessayez dans quelques minutes.";
        retryable = true;
      } else {
        linkUnavailableCode = "unreadable";
        linkUnavailableReason = cause.message;
      }
    } else if (m.watermarkedOnly) {
      linkUnavailableCode = "watermark";
      linkUnavailableReason = "TikTok ne met à disposition pour cette vidéo qu'une version avec filigrane incrusté. TokFlow ne fournit que des fichiers sans filigrane et ne retouche jamais l'image : ce lien ne peut donc pas être traité.";
    } else if (m.qualities.length === 0) {
      linkUnavailableCode = "no_stream";
      linkUnavailableReason = "Aucun flux vidéo public n'est proposé pour ce contenu (diaporama photo ou format non pris en charge).";
    } else if (m.durationSeconds && m.durationSeconds > config.maxDurationSeconds) {
      linkUnavailableCode = "too_long";
      linkUnavailableReason = `Cette vidéo dépasse la durée maximale traitée (${Math.round(config.maxDurationSeconds / 60)} min).`;
    }

    const thumb = m?.thumbnailUrl ?? o.thumbnailUrl;
    const result: AnalyzeResult = {
      // Ce lien est, par construction, une vidéo : un carrousel est refusé plus haut.
      kind: "video",
      id: link.id,
      url: link.url,
      username: link.username,
      title: m?.title ?? o.title,
      authorName: m?.authorName ?? o.authorName,
      thumbnail: thumb && isAllowedThumbnailUrl(thumb) ? `/api/thumbnail?u=${encodeURIComponent(thumb)}` : undefined,
      durationSeconds: m?.durationSeconds,
      linkDownload: !linkUnavailableReason,
      linkUnavailableCode,
      linkUnavailableReason,
      retryable,
      qualities: linkUnavailableReason ? [] : (m?.qualities ?? []),
    };
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // Filet de sécurité : chaque lien refusé laisse une trace technique (adresse sans ses paramètres, jamais l'adresse IP),
    // pour repérer une écriture de lien que TokFlow ne connaîtrait pas encore.
    if (err instanceof ApiError && ["UNSUPPORTED_URL", "INVALID_URL", "LINK_DEAD"].includes(err.code) && typeof refused === "string") {
      console.warn(`[tokflow] lien refusé (${err.code}${(err as { reason?: string }).reason ? `/${(err as { reason?: string }).reason}` : ""}) : ${extractTikTokLink(refused).split(/[?#]/)[0].replace(/[^\x21-\x7E]/g, "?").slice(0, 160)}`);
    }
    return respond(err);
  }
}

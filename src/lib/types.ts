import type { LinkQuality } from "./media/link-engine";

export type AnalyzeResult = {
  /** Nature de la publication, décidée par le serveur : plus de devinette côté navigateur. */
  kind: "video" | "photo";
  id: string;
  url: string;
  username: string;
  title?: string;
  authorName?: string;
  thumbnail?: string;
  durationSeconds?: number;
  /** Le téléchargement direct depuis le lien est-il possible pour ce contenu ? */
  linkDownload: boolean;
  /** Code stable de la raison, à traduire côté navigateur. */
  linkUnavailableCode?: string;
  /** Raison lisible lorsque `linkDownload` est faux. */
  linkUnavailableReason?: string;
  /** Vrai si l'échec est probablement passager : réessayer a du sens. */
  retryable?: boolean;
  /** Qualités du flux d'origine, sans filigrane incrusté. */
  qualities: LinkQuality[];
};

export type ApiErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string>; reason?: string; retryAfter?: number };
};

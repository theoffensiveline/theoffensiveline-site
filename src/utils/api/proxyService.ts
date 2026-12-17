/**
 * Shared helper for reaching the Vercel proxy-service endpoints. The service
 * base URL is stored in Firestore at config/discord.webhookServiceUrl; each
 * endpoint lives at {base}/api/{name} (webhook, espn, yahoo, tiktok).
 * The base is fetched once per session and cached — endpoint paths are
 * applied per call.
 */
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";

let _baseUrlPromise: Promise<string> | null = null;

function getProxyBaseUrl(): Promise<string> {
  if (_baseUrlPromise) return _baseUrlPromise;
  _baseUrlPromise = getDoc(doc(db, "config", "discord"))
    .then((snap) => {
      const webhookServiceUrl: string = snap.exists() ? (snap.data().webhookServiceUrl ?? "") : "";
      if (!webhookServiceUrl) {
        _baseUrlPromise = null;
        return "";
      }
      const url = new URL(webhookServiceUrl);
      url.pathname = "/";
      return url.origin;
    })
    .catch((err) => {
      console.error("[proxyService] Failed to fetch proxy URL from Firestore:", err);
      _baseUrlPromise = null;
      return "";
    });
  return _baseUrlPromise;
}

/** Resolve the full URL for a proxy endpoint (e.g. "/api/tiktok"), or "" if unconfigured. */
export async function getProxyEndpoint(pathname: string): Promise<string> {
  const base = await getProxyBaseUrl();
  return base ? `${base}${pathname}` : "";
}

/** Build a share URL pointing at the OG-enabled share route for a newsletter or issue. */
export function buildShareUrl(baseOrigin: string, newsletterId: string, issueId?: string): string {
  const origin = baseOrigin.replace(/\/+$/, "");
  const encodedNewsletter = encodeURIComponent(newsletterId);
  if (issueId) {
    return `${origin}/s/${encodedNewsletter}/${encodeURIComponent(issueId)}`;
  }
  return `${origin}/s/${encodedNewsletter}`;
}

/**
 * Resolve the OG-enabled share URL for a newsletter or issue, preferring
 * REACT_APP_SHARE_ORIGIN (e.g. a custom share subdomain) and falling back to
 * the configured proxy-service origin. Returns null if neither is configured.
 */
export async function getShareUrl(newsletterId: string, issueId?: string): Promise<string | null> {
  const configuredOrigin = process.env.REACT_APP_SHARE_ORIGIN?.trim();
  const base = configuredOrigin || (await getProxyBaseUrl());
  return base ? buildShareUrl(base, newsletterId, issueId) : null;
}

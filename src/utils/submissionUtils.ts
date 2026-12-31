import { getProxyEndpoint } from "./api/proxyService";

/**
 * Helpers for user-submitted newsletter content (#submit). A submission's
 * `text` field is free-form: bare image URLs render as <img>, bare video URLs
 * render as <video>, bare tweet URLs render as embedded tweets, bare Instagram
 * reel/post URLs render as Instagram embeds, bare TikTok video URLs render as
 * TikTok embeds, everything else is plain text.
 */

/** True if a string is a bare http(s) URL (no whitespace or surrounding prose). */
export function isBareUrl(s: string): boolean {
  return /^https?:\/\/\S+$/i.test(s.trim());
}

/**
 * Extract a normalized http(s) image URL if a string is a bare direct image
 * link (with or without http(s)://, no whitespace, common image extension).
 * Returns null otherwise.
 */
export function getImageUrl(s: string): string | null {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  if (
    !/^(?:https?:\/\/[^/\s]+\/|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)\S*\.(png|jpe?g|gif|webp|svg|bmp)(?:[?#]\S*)?$/i.test(
      trimmed
    )
  ) {
    return null;
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** True if a string is a bare image URL (no whitespace, common image extension). */
export function isImageUrl(s: string): boolean {
  return getImageUrl(s) !== null;
}

/**
 * Extract a normalized http(s) video URL if a string is a bare direct video
 * link (with or without http(s)://, no whitespace, common video extension).
 * Rewrites Imgur .gifv wrapper URLs to their underlying .mp4 stream so they
 * play directly in a <video> element. Returns null otherwise.
 */
export function getVideoUrl(s: string): string | null {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  if (
    !/^(?:https?:\/\/[^/\s]+\/|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)\S*\.(mp4|webm|mov|m4v|ogv|ogg|gifv)(?:[?#]\S*)?$/i.test(
      trimmed
    )
  ) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\.gifv(?=[?#]|$)/i, ".mp4");
}

/** True if a string is a bare direct video URL (no whitespace, common video extension). */
export function isVideoUrl(s: string): boolean {
  return getVideoUrl(s) !== null;
}

/**
 * Extract the tweet ID if a string is a bare twitter.com/x.com status URL
 * (no surrounding whitespace or prose). Returns null otherwise.
 */
export function getTweetId(s: string): string | null {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  const match =
    /^https?:\/\/(?:www\.|mobile\.)?(?:twitter\.com|x\.com)\/(?:i\/web|[A-Za-z0-9_]+)\/status(?:es)?\/(\d+)/i.exec(
      trimmed
    );
  return match ? match[1] : null;
}

/**
 * Extract a canonical embed permalink if a string is a bare instagram.com
 * reel/post URL (no surrounding whitespace or prose). Returns null otherwise.
 * Handles /reel/, /reels/, and /p/ paths, optional username prefixes
 * (instagram.com/{user}/reel/{id}), and trailing slashes/query strings.
 */
export function getInstagramEmbedUrl(s: string): string | null {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  const match =
    /^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(reels?|p)\/([A-Za-z0-9_-]+)/i.exec(
      trimmed
    );
  if (!match) return null;
  const type = match[1].toLowerCase() === "reels" ? "reel" : match[1].toLowerCase();
  return `https://www.instagram.com/${type}/${match[2]}/`;
}

export interface TikTokEmbedData {
  /** Canonical video URL with tracking params stripped — used as `cite`. */
  url: string;
  /** Numeric video/photo ID for `data-video-id`. */
  videoId: string;
  /** TikTok username without @ — used for the fallback link. */
  username: string;
}

/**
 * Extract embed data if a string is a bare tiktok.com/@{user}/video/{id} (or
 * /photo/{id}) URL, canonicalized with query/tracking params stripped.
 * Returns null otherwise — including /t/, vm.tiktok.com, and vt.tiktok.com
 * short links, which encode a share token rather than the video ID (see
 * resolveTikTokUrl for resolving those).
 */
export function getTikTokEmbedData(s: string): TikTokEmbedData | null {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  const match =
    /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([A-Za-z0-9_.]+)\/(video|photo)\/(\d+)/i.exec(trimmed);
  if (!match) return null;
  const username = match[1];
  const type = match[2].toLowerCase();
  const videoId = match[3];
  return {
    url: `https://www.tiktok.com/@${username}/${type}/${videoId}`,
    videoId,
    username,
  };
}

/**
 * True if a string is a bare URL on any TikTok host (tiktok.com, vm., vt.),
 * regardless of path. Used to route into resolveTikTokUrl — short links
 * encode a share token instead of a video ID and need resolving.
 */
export function isTikTokUrl(s: string): boolean {
  const trimmed = s.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return false;
  return /^https?:\/\/(?:(?:www\.|m\.)?tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\/\S+/i.test(
    trimmed
  );
}

const tiktokResolveCache = new Map<string, Promise<TikTokEmbedData | null>>();

/** Pull the canonical video URL out of a TikTok oEmbed response's markup. */
function tiktokDataFromOembed(data: { html?: string } | null): TikTokEmbedData | null {
  const cite = /cite="([^"]+)"/.exec(data?.html ?? "")?.[1];
  return cite ? getTikTokEmbedData(cite) : null;
}

async function fetchTikTokOembed(url: string): Promise<TikTokEmbedData | null> {
  try {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
    return tiktokDataFromOembed(res.ok ? await res.json() : null);
  } catch {
    return null;
  }
}

/* Browsers with tracking protection block direct tiktok.com requests — fall
   back to the Vercel proxy, which calls the same oEmbed endpoint
   server-side. Empty endpoint means the proxy isn't configured/deployed. */
async function fetchTikTokOembedViaProxy(url: string): Promise<TikTokEmbedData | null> {
  try {
    const endpoint = await getProxyEndpoint("/api/tiktok");
    if (!endpoint) return null;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    return tiktokDataFromOembed(res.ok ? await res.json() : null);
  } catch {
    return null;
  }
}

/**
 * Resolve any bare TikTok URL to embed data. Canonical @user/video/{id} URLs
 * parse locally; everything else (short links like /t/{code}, vm., vt.) goes
 * through TikTok's public oEmbed endpoint — it's CORS-enabled and follows
 * TikTok's own redirects server-side, returning the canonical URL in the
 * `cite` attribute of its embed markup. If the direct request is blocked
 * (tracking protection, etc.) it retries through the Vercel proxy. Results
 * are cached in-memory so repeat renders share one request. Resolves to null
 * when unresolvable.
 */
export function resolveTikTokUrl(url: string): Promise<TikTokEmbedData | null> {
  const trimmed = url.trim();
  const direct = getTikTokEmbedData(trimmed);
  if (direct) return Promise.resolve(direct);
  if (!isTikTokUrl(trimmed)) return Promise.resolve(null);
  const cached = tiktokResolveCache.get(trimmed);
  if (cached) return cached;
  const promise = (async () =>
    (await fetchTikTokOembed(trimmed)) ?? fetchTikTokOembedViaProxy(trimmed))();
  tiktokResolveCache.set(trimmed, promise);
  return promise;
}

const IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i;

/** True if a string is a base64-encoded image data URL produced by direct upload. */
export function isImageDataUrl(s: string): boolean {
  return IMAGE_DATA_URL_RE.test(s.trim());
}

export type SubmissionBlock =
  | { kind: "image"; src: string }
  | { kind: "video"; src: string }
  | { kind: "tweet"; tweetId: string; url: string }
  | { kind: "instagram"; url: string }
  | { kind: "tiktok"; url: string }
  | { kind: "link"; url: string }
  | { kind: "text"; text: string };

function classifyLineBlock(line: string): Exclude<SubmissionBlock, { kind: "text" }> | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (isImageDataUrl(trimmed)) return { kind: "image", src: trimmed };
  const imageUrl = getImageUrl(trimmed);
  if (imageUrl) return { kind: "image", src: imageUrl };
  const videoUrl = getVideoUrl(trimmed);
  if (videoUrl) return { kind: "video", src: videoUrl };
  const tweetId = getTweetId(trimmed);
  if (tweetId) return { kind: "tweet", tweetId, url: trimmed };
  const instagramUrl = getInstagramEmbedUrl(trimmed);
  if (instagramUrl) return { kind: "instagram", url: instagramUrl };
  if (isTikTokUrl(trimmed)) return { kind: "tiktok", url: trimmed };
  if (isBareUrl(trimmed)) return { kind: "link", url: trimmed };
  return null;
}

/*
 * Parse submission text into renderable blocks so captions and bare media or
 * social URLs can be combined in one submission while remaining backwards
 * compatible with single-URL submissions.
 */
export function parseSubmissionBlocks(raw: string): SubmissionBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: SubmissionBlock[] = [];
  let proseLines: string[] = [];

  const flushProse = () => {
    while (proseLines.length > 0 && proseLines[0].trim() === "") proseLines.shift();
    while (proseLines.length > 0 && proseLines[proseLines.length - 1].trim() === "") {
      proseLines.pop();
    }
    if (proseLines.length > 0) {
      blocks.push({ kind: "text", text: proseLines.join("\n") });
      proseLines = [];
    }
  };

  for (const line of lines) {
    const mediaBlock = classifyLineBlock(line);
    if (mediaBlock) {
      flushProse();
      blocks.push(mediaBlock);
    } else if (line.trim() === "") {
      if (proseLines.length > 0) proseLines.push("");
    } else {
      proseLines.push(line);
    }
  }

  flushProse();
  return blocks;
}

/** Combine an optional text caption and an optional uploaded image data URL. */
export function composeSubmissionText(
  caption: string,
  attachedImageDataUrl: string | null
): string {
  const parts: string[] = [];
  const trimmedCaption = caption.trim();
  if (trimmedCaption) parts.push(trimmedCaption);
  if (attachedImageDataUrl && isImageDataUrl(attachedImageDataUrl)) {
    parts.push(attachedImageDataUrl.trim());
  }
  return parts.join("\n");
}

/*
 * Split a stored submission into editable caption text and an extracted
 * uploaded image data URL so raw base64 is never dumped into the edit box.
 */
export function splitSubmissionForEdit(raw: string): {
  text: string;
  attachedImageDataUrl: string | null;
} {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let attachedImageDataUrl: string | null = null;
  const remaining: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!attachedImageDataUrl && isImageDataUrl(trimmed)) {
      attachedImageDataUrl = trimmed;
    } else {
      remaining.push(line);
    }
  }

  return {
    text: remaining.join("\n").trim(),
    attachedImageDataUrl,
  };
}

/** Return URLs of bare link lines that will render as plain links rather than embeds. */
export function findUnembeddableBareLinks(raw: string): string[] {
  return parseSubmissionBlocks(raw)
    .filter((b): b is Extract<SubmissionBlock, { kind: "link" }> => b.kind === "link")
    .map((b) => b.url);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Couldn't read that image file."));
      }
    };
    reader.onerror = () => reject(new Error("Couldn't read that image file."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't decode that image file."));
    img.src = src;
  });
}

/*
 * Resize and compress a user-selected or pasted image into a data URL sized
 * safely below Firestore's 1 MiB document limit. GIFs are kept raw to preserve
 * animation when they already fit under the byte budget.
 */
export async function compressImageToDataUrl(
  file: File,
  options?: { maxDimension?: number; maxDataUrlLength?: number }
): Promise<string> {
  const maxDimension = options?.maxDimension ?? 1200;
  const maxDataUrlLength = options?.maxDataUrlLength ?? 450_000;

  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (PNG, JPG, GIF, or WebP).");
  }

  if (file.type === "image/gif") {
    const gifDataUrl = await readFileAsDataUrl(file);
    if (gifDataUrl.length <= maxDataUrlLength) return gifDataUrl;
    throw new Error(
      "That GIF is too large to attach directly — upload it to Imgur/Giphy and paste the direct .gif link instead."
    );
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const passes = [maxDimension, Math.min(maxDimension, 800)];
    const qualities = [0.82, 0.7, 0.55, 0.4];

    for (const dim of passes) {
      const largest = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      const scale = Math.min(1, dim / largest);
      const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Your browser couldn't initialize an image canvas.");
      }

      const supportsWebp = canvas.toDataURL("image/webp", 0.8).startsWith("data:image/webp");
      const mime = supportsWebp ? "image/webp" : "image/jpeg";
      if (!supportsWebp) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL(mime, quality);
        if (dataUrl.length <= maxDataUrlLength) {
          return dataUrl;
        }
      }
    }

    throw new Error(
      "Image is still too large after resizing — try a smaller screenshot or link it directly."
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

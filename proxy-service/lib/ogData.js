const axios = require("axios");

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "theoffensiveline-d8493";
const SITE_ORIGIN = (process.env.SITE_ORIGIN || "https://theoffensiveline.net").replace(/\/$/, "");
const FIRESTORE_DOC_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

const VALID_NEWSLETTER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const VALID_ISSUE_ID = /^\d{4}_(w\d{2}|x\d{10,16})$/;

const FALLBACK_TITLE = "The Offensive Line";
const FALLBACK_DESCRIPTION = "Fantasy football newsletters and analysis.";

function decodeFirestoreValue(val) {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return parseInt(val.integerValue, 10);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) {
    const values = val.arrayValue && Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return values.map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    return decodeFirestoreFields(val.mapValue && val.mapValue.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields) {
  if (!fields || typeof fields !== "object") return {};
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(value);
  }
  return out;
}

function isPublicNewsletter(newsletter) {
  return Boolean(newsletter && newsletter.privacy !== "league_only");
}

function isLiveIssue(issue, nowMs = Date.now()) {
  if (!issue) return false;
  if (issue.status === "published") return true;
  if (issue.scheduledPublishAt) {
    const t = Date.parse(issue.scheduledPublishAt);
    return !Number.isNaN(t) && t <= nowMs;
  }
  return false;
}

function collectTiptapText(node, parts) {
  if (!node || typeof node !== "object") return;
  if (node.type === "text" && typeof node.text === "string") {
    parts.push(node.text);
    return;
  }
  if (Array.isArray(node.content)) {
    const isBlock = node.type === "paragraph" || node.type === "heading" || node.type === "listItem";
    for (const child of node.content) {
      collectTiptapText(child, parts);
    }
    if (isBlock) {
      parts.push(" ");
    }
  }
}

function truncateAtWord(text, maxLen) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

function extractIssueExcerpt(sections, maxLen = 150) {
  if (!Array.isArray(sections)) return "";
  for (const sec of sections) {
    if (!sec || sec.type !== "editor-text" || !sec.body) continue;
    const parts = [];
    collectTiptapText(sec.body, parts);
    const collapsed = parts.join("").replace(/\s+/g, " ").trim();
    if (collapsed) {
      return truncateAtWord(collapsed, maxLen);
    }
  }
  return "";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function defaultFetchDoc(docPath) {
  try {
    const res = await axios.get(`${FIRESTORE_DOC_BASE}/${docPath}`, { timeout: 4000 });
    if (!res.data || !res.data.fields) return null;
    return decodeFirestoreFields(res.data.fields);
  } catch {
    return null;
  }
}

function makeFallbackMeta(canonicalUrl) {
  return {
    isFallback: true,
    kind: "fallback",
    newsletterName: FALLBACK_TITLE,
    headline: FALLBACK_TITLE,
    cardHeadline: FALLBACK_TITLE,
    editionStamp: "EXTRA!",
    cardTeaser: FALLBACK_DESCRIPTION,
    seasonLabel: "",
    editorName: "",
    ogTitle: FALLBACK_TITLE,
    ogDescription: FALLBACK_DESCRIPTION,
    canonicalUrl,
  };
}

async function resolveShareMetadata({
  newsletterId,
  issueId,
  fetchDoc = defaultFetchDoc,
  nowMs = Date.now(),
}) {
  const validNewsletter =
    typeof newsletterId === "string" && VALID_NEWSLETTER_ID.test(newsletterId);
  const hasIssueParam = typeof issueId === "string" && issueId.length > 0;
  const validIssue = !hasIssueParam || VALID_ISSUE_ID.test(issueId);

  let canonicalUrl = `${SITE_ORIGIN}/`;
  if (validNewsletter && hasIssueParam && validIssue) {
    canonicalUrl = `${SITE_ORIGIN}/n/${encodeURIComponent(newsletterId)}/issue/${encodeURIComponent(issueId)}`;
  } else if (validNewsletter && !hasIssueParam) {
    canonicalUrl = `${SITE_ORIGIN}/n/${encodeURIComponent(newsletterId)}`;
  }

  if (!validNewsletter || !validIssue) {
    return makeFallbackMeta(canonicalUrl);
  }

  const newsletter = await fetchDoc(`newsletters/${encodeURIComponent(newsletterId)}`);
  if (!isPublicNewsletter(newsletter)) {
    return makeFallbackMeta(canonicalUrl);
  }

  const newsletterName =
    typeof newsletter.name === "string" && newsletter.name.trim()
      ? newsletter.name.trim()
      : FALLBACK_TITLE;
  const editorName =
    typeof newsletter.editorName === "string" && newsletter.editorName.trim()
      ? newsletter.editorName.trim()
      : "";

  if (hasIssueParam) {
    const issue = await fetchDoc(
      `newsletters/${encodeURIComponent(newsletterId)}/issues/${encodeURIComponent(issueId)}`
    );
    if (!isLiveIssue(issue, nowMs)) {
      return makeFallbackMeta(canonicalUrl);
    }

    const rawTitle =
      typeof issue.title === "string" && issue.title.trim() ? issue.title.trim() : "";
    const hasWeek = typeof issue.week === "number" && Number.isFinite(issue.week);
    const headline = rawTitle
      ? hasWeek
        ? `Week ${issue.week}: ${rawTitle}`
        : rawTitle
      : hasWeek
        ? `Week ${issue.week}`
        : "Special Issue";

    const cardHeadline = rawTitle
      ? rawTitle
      : hasWeek
        ? `Week ${issue.week} Recap`
        : "Special Issue";
    const editionStamp = hasWeek ? `WEEK ${issue.week} EDITION` : "SPECIAL EDITION";

    const ogTitle = `${headline} · ${newsletterName}`;
    const hasSeason = typeof issue.season === "number" && Number.isFinite(issue.season);
    const seasonLabel = hasWeek
      ? hasSeason
        ? `${issue.season} · Week ${issue.week}`
        : `Week ${issue.week}`
      : hasSeason
        ? `${issue.season} Season`
        : "";

    const rawPreview =
      typeof issue.previewText === "string" && issue.previewText.trim()
        ? truncateAtWord(issue.previewText, 150)
        : "";
    const excerpt = rawPreview || extractIssueExcerpt(issue.sections, 140);
    const fallbackIssueDesc = [
      seasonLabel,
      editorName ? `Edited by ${editorName}` : "",
      newsletterName,
    ]
      .filter(Boolean)
      .join(" · ");

    const cardTeaser = excerpt || "Matchups, awards, standings & weekly stats inside.";

    return {
      isFallback: false,
      kind: "issue",
      newsletterName,
      headline,
      cardHeadline,
      editionStamp,
      cardTeaser,
      seasonLabel,
      editorName,
      ogTitle,
      ogDescription: excerpt || fallbackIssueDesc || FALLBACK_DESCRIPTION,
      canonicalUrl,
    };
  }

  const seasons = Array.isArray(newsletter.seasons) ? newsletter.seasons : [];
  const numericSeasons = seasons
    .map((s) => (s && typeof s.season === "number" ? s.season : NaN))
    .filter((y) => Number.isFinite(y));
  const maxSeason = numericSeasons.length > 0 ? Math.max(...numericSeasons) : null;
  const seasonLabel = maxSeason ? `${maxSeason} Season` : "Fantasy Football Newsletter";
  const editionStamp = maxSeason ? `${maxSeason} SEASON` : "NEWSLETTER";

  const ogTitle =
    newsletterName === FALLBACK_TITLE ? newsletterName : `${newsletterName} — ${FALLBACK_TITLE}`;
  const ogDescription = editorName
    ? `Fantasy football newsletter edited by ${editorName}.`
    : "Fantasy football newsletters and weekly recaps.";

  return {
    isFallback: false,
    kind: "newsletter",
    newsletterName,
    headline: newsletterName,
    cardHeadline: newsletterName,
    editionStamp,
    cardTeaser: "Weekly recaps, standings, awards & league commentary.",
    seasonLabel,
    editorName,
    ogTitle,
    ogDescription,
    canonicalUrl,
  };
}

function buildShareHtml({ meta, ogImageUrl, ogImageWidth, ogImageHeight, shareUrl }) {
  const safeTitle = escapeHtml(meta.ogTitle);
  const safeDesc = escapeHtml(meta.ogDescription);
  const safeShareUrl = escapeHtml(shareUrl);
  const safeCanonical = escapeHtml(meta.canonicalUrl);
  const safeImageUrl = escapeHtml(ogImageUrl);
  const ogType = meta.kind === "issue" ? "article" : "website";
  const jsRedirectTarget = JSON.stringify(meta.canonicalUrl).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:site_name" content="${FALLBACK_TITLE}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeShareUrl}" />
  <meta property="og:image" content="${safeImageUrl}" />
  <meta property="og:image:width" content="${ogImageWidth}" />
  <meta property="og:image:height" content="${ogImageHeight}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:alt" content="${safeTitle}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${safeImageUrl}" />
  <link rel="canonical" href="${safeCanonical}" />
  <link rel="apple-touch-icon" href="${SITE_ORIGIN}/logo.png" />
  <script>window.location.replace(${jsRedirectTarget});</script>
</head>
<body style="margin:0;background:#2E333D;color:#ECECDF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center;">
  <div>
    <h1 style="margin:0 0 12px;font-size:22px;">${safeTitle}</h1>
    <p style="margin:0 0 20px;opacity:0.8;">${safeDesc}</p>
    <a href="${safeCanonical}" style="color:#20A4F4;font-weight:600;text-decoration:none;">Continue to The Offensive Line →</a>
  </div>
</body>
</html>`;
}

module.exports = {
  FIREBASE_PROJECT_ID,
  SITE_ORIGIN,
  VALID_NEWSLETTER_ID,
  VALID_ISSUE_ID,
  decodeFirestoreValue,
  decodeFirestoreFields,
  isPublicNewsletter,
  isLiveIssue,
  truncateAtWord,
  extractIssueExcerpt,
  escapeHtml,
  resolveShareMetadata,
  buildShareHtml,
};

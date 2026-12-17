const { SITE_ORIGIN, resolveShareMetadata, buildShareHtml } = require("../lib/ogData");

function getSelfOrigin(req) {
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const proto =
    typeof protoHeader === "string" && protoHeader.length > 0
      ? protoHeader.split(",")[0].trim()
      : "https";
  const hostHeader = req.headers?.["x-forwarded-host"] || req.headers?.host;
  const host =
    typeof hostHeader === "string" && hostHeader.length > 0
      ? hostHeader.split(",")[0].trim()
      : "";
  return host ? `${proto}://${host}` : SITE_ORIGIN;
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const n = typeof req.query?.n === "string" ? req.query.n : undefined;
  const i = typeof req.query?.i === "string" ? req.query.i : undefined;
  const meta = await resolveShareMetadata({ newsletterId: n, issueId: i });

  const selfOrigin = getSelfOrigin(req);
  let shareUrl = meta.canonicalUrl;
  if (!meta.isFallback && n) {
    shareUrl = i
      ? `${selfOrigin}/s/${encodeURIComponent(n)}/${encodeURIComponent(i)}`
      : `${selfOrigin}/s/${encodeURIComponent(n)}`;
  }

  let ogImageUrl = `${SITE_ORIGIN}/banner_logo.png`;
  let ogImageWidth = 1200;
  let ogImageHeight = 400;

  if (!meta.isFallback && n) {
    ogImageUrl = `${selfOrigin}/api/og-image?n=${encodeURIComponent(n)}${
      i ? `&i=${encodeURIComponent(i)}` : ""
    }`;
    ogImageWidth = 1200;
    ogImageHeight = 630;
  }

  const html = buildShareHtml({
    meta,
    ogImageUrl,
    ogImageWidth,
    ogImageHeight,
    shareUrl,
  });

  const cacheControl = meta.isFallback
    ? "public, max-age=60, s-maxage=60"
    : "public, max-age=300, s-maxage=600, stale-while-revalidate=86400";

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", cacheControl);

  if (req.method === "HEAD") {
    return res.status(200).end();
  }
  return res.status(200).send(html);
};

const { SITE_ORIGIN, resolveShareMetadata, truncateAtWord } = (() => {
  const og = require("../lib/ogData");
  return {
    SITE_ORIGIN: og.SITE_ORIGIN,
    resolveShareMetadata: og.resolveShareMetadata,
    truncateAtWord: (str, maxLen) => {
      const s = String(str ?? "").trim();
      if (s.length <= maxLen) return s;
      const slice = s.slice(0, maxLen - 1);
      const lastSpace = slice.lastIndexOf(" ");
      const cut = lastSpace > Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice;
      return `${cut.trimEnd()}…`;
    },
  };
})();

function el(type, style, children) {
  return {
    type,
    props: {
      style,
      children,
    },
  };
}

async function renderOgCardPng(meta) {
  const { ImageResponse } = await import("@vercel/og");

  const headline = truncateAtWord(meta.headline || "The Offensive Line", 90);
  const headlineSize = headline.length <= 36 ? 58 : 46;
  const subtitle =
    meta.kind === "issue"
      ? truncateAtWord(meta.newsletterName || "", 80)
      : truncateAtWord(meta.ogDescription || "", 120);
  const subtitleSize = meta.kind === "issue" ? 30 : 26;
  const footerLeft = meta.editorName
    ? `Edited by ${truncateAtWord(meta.editorName, 45)}`
    : "Fantasy Football Newsletters & Analysis";

  const tree = el(
    "div",
    {
      width: "1200px",
      height: "630px",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      background: "linear-gradient(135deg, #2B303A 0%, #3A404C 100%)",
      color: "#ECECDF",
      fontFamily: "sans-serif",
    },
    [
      el(
        "div",
        {
          width: "100%",
          height: "10px",
          display: "flex",
          backgroundImage: "linear-gradient(90deg, #FF3366 0%, #20A4F4 100%)",
        },
        null
      ),
      el(
        "div",
        {
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 72px 48px",
        },
        [
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: "14px",
                },
                [
                  el(
                    "div",
                    {
                      width: "18px",
                      height: "18px",
                      borderRadius: "999px",
                      display: "flex",
                      backgroundImage: "linear-gradient(135deg, #FF3366 0%, #20A4F4 100%)",
                    },
                    null
                  ),
                  el(
                    "div",
                    {
                      display: "flex",
                      fontSize: "22px",
                      fontWeight: 700,
                      letterSpacing: "2px",
                      color: "rgba(236, 236, 223, 0.85)",
                    },
                    "THE OFFENSIVE LINE"
                  ),
                ]
              ),
              meta.seasonLabel
                ? el(
                    "div",
                    {
                      display: "flex",
                      alignItems: "center",
                      backgroundColor: "rgba(32, 164, 244, 0.18)",
                      border: "1px solid rgba(32, 164, 244, 0.55)",
                      borderRadius: "999px",
                      padding: "10px 22px",
                      fontSize: "22px",
                      fontWeight: 700,
                      color: "#6BC4FA",
                    },
                    meta.seasonLabel.toUpperCase()
                  )
                : el("div", { display: "flex" }, null),
            ]
          ),
          el(
            "div",
            {
              display: "flex",
              flexDirection: "column",
              gap: "18px",
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontSize: `${headlineSize}px`,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  color: "#ECECDF",
                },
                headline
              ),
              subtitle
                ? el(
                    "div",
                    {
                      display: "flex",
                      fontSize: `${subtitleSize}px`,
                      lineHeight: 1.35,
                      color:
                        meta.kind === "issue"
                          ? "rgba(236, 236, 223, 0.78)"
                          : "rgba(236, 236, 223, 0.75)",
                    },
                    subtitle
                  )
                : el("div", { display: "flex" }, null),
            ]
          ),
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              borderTop: "1px solid rgba(236, 236, 223, 0.16)",
              paddingTop: "24px",
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontSize: "22px",
                  color: "rgba(236, 236, 223, 0.65)",
                },
                footerLeft
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#20A4F4",
                },
                "theoffensiveline.net"
              ),
            ]
          ),
        ]
      ),
    ]
  );

  const imgRes = new ImageResponse(tree, {
    width: 1200,
    height: 630,
  });
  const arrayBuffer = await imgRes.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const n = typeof req.query?.n === "string" ? req.query.n : undefined;
    const i = typeof req.query?.i === "string" ? req.query.i : undefined;
    const meta = await resolveShareMetadata({ newsletterId: n, issueId: i });

    const png = await renderOgCardPng(meta);
    const cacheControl = meta.isFallback
      ? "public, max-age=60, s-maxage=60"
      : "public, max-age=300, s-maxage=600, stale-while-revalidate=86400";

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("Content-Length", String(png.length));

    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(png);
  } catch (err) {
    console.error("[og-image] Failed to render OG card:", err);
    return res.redirect(302, `${SITE_ORIGIN}/banner_logo.png`);
  }
}

module.exports = handler;
module.exports.renderOgCardPng = renderOgCardPng;

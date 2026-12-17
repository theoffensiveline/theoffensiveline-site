const fs = require("fs");
const path = require("path");
const { SITE_ORIGIN, resolveShareMetadata, truncateAtWord } = require("../lib/ogData");

const LOGO_PATH = path.join(__dirname, "..", "assets", "logo.png");
const LOGO_DATA_URI = `data:image/png;base64,${fs.readFileSync(LOGO_PATH).toString("base64")}`;

function el(type, props, children) {
  return {
    type,
    props: {
      ...props,
      ...(children !== undefined ? { children } : {}),
    },
  };
}

async function renderOgCardPng(meta) {
  const { ImageResponse } = await import("@vercel/og");

  const masthead = truncateAtWord(
    (meta.newsletterName || "The Offensive Line").toUpperCase(),
    36
  );
  const mastheadSize = masthead.length <= 24 ? 46 : 36;
  const stampText = (meta.editionStamp || "EXTRA!").toUpperCase();
  const headline = truncateAtWord(
    meta.cardHeadline || meta.headline || "The Offensive Line",
    80
  );
  const headlineSize = headline.length <= 32 ? 60 : 48;
  const teaser = truncateAtWord(
    meta.cardTeaser || meta.ogDescription || "Fantasy football newsletters and analysis.",
    150
  );
  const ctaLabel = meta.kind === "newsletter" ? "VIEW FEED →" : "READ ISSUE →";

  const tree = el(
    "div",
    {
      style: {
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "linear-gradient(180deg, #F4F3E8 0%, #ECECDF 65%, #E3E1CE 100%)",
        color: "#2E2E2E",
        fontFamily: "sans-serif",
      },
    },
    [
      el("div", {
        style: {
          width: "100%",
          height: "12px",
          display: "flex",
          backgroundImage: "linear-gradient(90deg, #FF3366 0%, #20A4F4 100%)",
        },
      }),
      el(
        "div",
        {
          style: {
            flex: 1,
            display: "flex",
            flexDirection: "column",
            padding: "26px 46px 24px",
          },
        },
        [
          // Top Masthead + Tilted Edition Stamp
          el(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                paddingBottom: "16px",
              },
            },
            [
              el(
                "div",
                {
                  style: {
                    display: "flex",
                    fontSize: `${mastheadSize}px`,
                    fontWeight: 900,
                    letterSpacing: "1px",
                    color: "#2E2E2E",
                  },
                },
                masthead
              ),
              el(
                "div",
                {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    backgroundColor: "#FF3366",
                    color: "#FFFFFF",
                    border: "3px solid #2E2E2E",
                    boxShadow: "4px 4px 0px #2E2E2E",
                    borderRadius: "8px",
                    padding: "8px 18px",
                    fontSize: "20px",
                    fontWeight: 800,
                    letterSpacing: "1px",
                    transform: "rotate(-3deg)",
                  },
                },
                stampText
              ),
            ]
          ),
          // Clean Classic Double Newspaper Rule
          el("div", {
            style: {
              width: "100%",
              height: "8px",
              display: "flex",
              borderTop: "3px solid #2E2E2E",
              borderBottom: "1.5px solid #2E2E2E",
            },
          }),
          // 2-Column Front Page Body
          el(
            "div",
            {
              style: {
                flex: 1,
                display: "flex",
                flexDirection: "row",
                paddingTop: "28px",
                gap: "36px",
              },
            },
            [
              el(
                "div",
                {
                  style: {
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  },
                },
                [
                  el(
                    "div",
                    {
                      style: {
                        display: "flex",
                        flexDirection: "column",
                        gap: "22px",
                      },
                    },
                    [
                      el(
                        "div",
                        {
                          style: {
                            display: "flex",
                            fontSize: `${headlineSize}px`,
                            fontWeight: 900,
                            lineHeight: 1.08,
                            color: "#1E1E1E",
                          },
                        },
                        headline
                      ),
                      el(
                        "div",
                        {
                          style: {
                            display: "flex",
                            flexDirection: "row",
                            alignItems: "stretch",
                            gap: "16px",
                          },
                        },
                        [
                          el("div", {
                            style: {
                              width: "6px",
                              borderRadius: "4px",
                              display: "flex",
                              backgroundImage:
                                "linear-gradient(180deg, #FF3366 0%, #20A4F4 100%)",
                            },
                          }),
                          el(
                            "div",
                            {
                              style: {
                                flex: 1,
                                display: "flex",
                                fontSize: "26px",
                                lineHeight: 1.4,
                                color: "#3A404C",
                              },
                            },
                            teaser
                          ),
                        ]
                      ),
                    ]
                  ),
                  el(
                    "div",
                    {
                      style: {
                        display: "flex",
                        fontSize: "17px",
                        fontWeight: 800,
                        letterSpacing: "1.4px",
                        color: "#1557B0",
                      },
                    },
                    "THEOFFENSIVELINE.NET"
                  ),
                ]
              ),
              // Right Circular Logo Spotlight + CTA
              el(
                "div",
                {
                  style: {
                    width: "290px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    borderLeft: "2px solid rgba(46, 46, 46, 0.25)",
                    paddingLeft: "32px",
                    gap: "20px",
                  },
                },
                [
                  el(
                    "div",
                    {
                      style: {
                        display: "flex",
                        borderRadius: "999px",
                        border: "4px solid #2E2E2E",
                        boxShadow: "6px 6px 0px rgba(46, 46, 46, 0.22)",
                        overflow: "hidden",
                        backgroundColor: "#71816D",
                      },
                    },
                    el("img", {
                      src: LOGO_DATA_URI,
                      width: 232,
                      height: 232,
                      style: { objectFit: "cover" },
                    })
                  ),
                  el(
                    "div",
                    {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        backgroundColor: "#20A4F4",
                        color: "#FFFFFF",
                        border: "2.5px solid #2E2E2E",
                        boxShadow: "3px 3px 0px #2E2E2E",
                        borderRadius: "999px",
                        padding: "9px 24px",
                        fontSize: "18px",
                        fontWeight: 800,
                        letterSpacing: "0.8px",
                      },
                    },
                    ctaLabel
                  ),
                ]
              ),
            ]
          ),
        ]
      ),
      el("div", {
        style: {
          width: "100%",
          height: "8px",
          display: "flex",
          backgroundImage: "linear-gradient(90deg, #20A4F4 0%, #FF3366 100%)",
        },
      }),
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

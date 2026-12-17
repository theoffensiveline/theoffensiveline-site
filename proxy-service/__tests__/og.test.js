const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  decodeFirestoreFields,
  resolveShareMetadata,
  buildShareHtml,
  SITE_ORIGIN,
} = require("../lib/ogData");
const { renderOgCardPng } = require("../api/og-image");

describe("decodeFirestoreFields", () => {
  it("decodes Firestore REST value types including nested Tiptap maps and arrays", () => {
    const decoded = decodeFirestoreFields({
      name: { stringValue: "The Offensive Line" },
      season: { integerValue: "2026" },
      week: { integerValue: "12" },
      nullWeek: { nullValue: null },
      score: { doubleValue: 142.5 },
      verified: { booleanValue: true },
      scheduledPublishAt: { timestampValue: "2026-11-24T18:00:00Z" },
      seasons: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  leagueId: { stringValue: "12345" },
                  season: { integerValue: "2026" },
                  verified: { booleanValue: true },
                },
              },
            },
          ],
        },
      },
      sections: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  id: { stringValue: "sec-1" },
                  type: { stringValue: "editor-text" },
                  body: {
                    mapValue: {
                      fields: {
                        type: { stringValue: "doc" },
                        content: {
                          arrayValue: {
                            values: [
                              {
                                mapValue: {
                                  fields: {
                                    type: { stringValue: "paragraph" },
                                    content: {
                                      arrayValue: {
                                        values: [
                                          {
                                            mapValue: {
                                              fields: {
                                                type: { stringValue: "text" },
                                                text: { stringValue: "What a blowout week!" },
                                              },
                                            },
                                          },
                                        ],
                                      },
                                    },
                                  },
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      },
    });

    assert.equal(decoded.name, "The Offensive Line");
    assert.equal(decoded.season, 2026);
    assert.equal(decoded.week, 12);
    assert.equal(decoded.nullWeek, null);
    assert.equal(decoded.score, 142.5);
    assert.equal(decoded.verified, true);
    assert.equal(decoded.scheduledPublishAt, "2026-11-24T18:00:00Z");
    assert.deepEqual(decoded.seasons, [{ leagueId: "12345", season: 2026, verified: true }]);
    assert.equal(
      decoded.sections[0].body.content[0].content[0].text,
      "What a blowout week!"
    );
  });
});

function makeFetcher(docs) {
  return async (docPath) => docs[docPath] ?? null;
}

describe("resolveShareMetadata", () => {
  const baseNewsletter = {
    name: "Gridiron Gazette",
    editorName: "Trevor",
    privacy: "public",
    seasons: [{ season: 2025 }, { season: 2026 }],
  };

  it("formats published weekly issue with custom title and Tiptap excerpt", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w12",
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w12": {
          status: "published",
          season: 2026,
          week: 12,
          title: "Thanksgiving Chaos",
          sections: [
            { id: "awards", type: "awards" },
            {
              id: "txt-1",
              type: "editor-text",
              body: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Three upsets shook up the playoff race." }],
                  },
                ],
              },
            },
          ],
        },
      }),
    });

    assert.equal(meta.isFallback, false);
    assert.equal(meta.kind, "issue");
    assert.equal(meta.headline, "Week 12: Thanksgiving Chaos");
    assert.equal(meta.cardHeadline, "Thanksgiving Chaos");
    assert.equal(meta.editionStamp, "WEEK 12 EDITION");
    assert.equal(meta.ogTitle, "Week 12: Thanksgiving Chaos · Gridiron Gazette");
    assert.equal(meta.ogDescription, "Three upsets shook up the playoff race.");
    assert.equal(meta.cardTeaser, "Three upsets shook up the playoff race.");
    assert.equal(meta.seasonLabel, "2026 · Week 12");
    assert.equal(meta.canonicalUrl, `${SITE_ORIGIN}/n/nl-1/issue/2026_w12`);
  });

  it("prefers custom previewText over opening commentary when provided", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w12",
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w12": {
          status: "published",
          season: 2026,
          week: 12,
          title: "Thanksgiving Chaos",
          previewText: "Custom editor hook for iMessage and feed cards.",
          sections: [
            {
              id: "txt-1",
              type: "editor-text",
              body: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Opening commentary that should be overridden." }],
                  },
                ],
              },
            },
          ],
        },
      }),
    });

    assert.equal(meta.ogDescription, "Custom editor hook for iMessage and feed cards.");
    assert.equal(meta.cardTeaser, "Custom editor hook for iMessage and feed cards.");
  });

  it("falls back to stats-based summary when issue has no commentary", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w04",
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w04": {
          status: "published",
          season: 2026,
          week: 4,
          title: "",
          previewText: "   ",
          sections: [{ id: "awards", type: "awards" }],
        },
      }),
    });

    assert.equal(meta.isFallback, false);
    assert.equal(meta.headline, "Week 4");
    assert.equal(meta.cardHeadline, "Week 4 Recap");
    assert.equal(meta.editionStamp, "WEEK 4 EDITION");
    assert.equal(meta.ogTitle, "Week 4 · Gridiron Gazette");
    assert.match(meta.ogDescription, /2026 · Week 4/);
    assert.match(meta.ogDescription, /Edited by Trevor/);
    assert.match(meta.cardTeaser, /Matchups, awards/);
  });

  it("formats ad-hoc special issues without a week number", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_x1734400000000",
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_x1734400000000": {
          status: "published",
          season: 2026,
          week: null,
          title: "Preseason Address",
          sections: [],
        },
      }),
    });

    assert.equal(meta.isFallback, false);
    assert.equal(meta.headline, "Preseason Address");
    assert.equal(meta.seasonLabel, "2026 Season");
    assert.equal(meta.ogTitle, "Preseason Address · Gridiron Gazette");
  });

  it("treats past-scheduled draft issues as live", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w05",
      nowMs: Date.parse("2026-10-10T12:00:00Z"),
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w05": {
          status: "draft",
          scheduledPublishAt: "2026-10-10T10:00:00Z",
          season: 2026,
          week: 5,
          title: "Scheduled Drop",
          sections: [],
        },
      }),
    });

    assert.equal(meta.isFallback, false);
    assert.equal(meta.headline, "Week 5: Scheduled Drop");
  });

  it("hides future-scheduled and draft issues behind generic fallback", async () => {
    const nowMs = Date.parse("2026-10-10T12:00:00Z");

    const future = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w06",
      nowMs,
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w06": {
          status: "draft",
          scheduledPublishAt: "2026-10-10T18:00:00Z",
          season: 2026,
          week: 6,
          title: "Secret Draft Title",
          sections: [],
        },
      }),
    });
    assert.equal(future.isFallback, true);
    assert.equal(future.ogTitle, "The Offensive Line");
    assert.doesNotMatch(future.ogTitle + future.ogDescription, /Secret Draft Title/);

    const draft = await resolveShareMetadata({
      newsletterId: "nl-1",
      issueId: "2026_w07",
      nowMs,
      fetchDoc: makeFetcher({
        "newsletters/nl-1": baseNewsletter,
        "newsletters/nl-1/issues/2026_w07": {
          status: "draft",
          scheduledPublishAt: null,
          season: 2026,
          week: 7,
          title: "Unpublished Secret",
          sections: [],
        },
      }),
    });
    assert.equal(draft.isFallback, true);
    assert.doesNotMatch(draft.ogTitle + draft.ogDescription, /Unpublished Secret/);
  });

  it("hides league_only newsletters and their issues behind generic fallback", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "priv-1",
      issueId: "2026_w01",
      fetchDoc: makeFetcher({
        "newsletters/priv-1": {
          name: "Private League Name",
          editorName: "Secret Editor",
          privacy: "league_only",
        },
        "newsletters/priv-1/issues/2026_w01": {
          status: "published",
          season: 2026,
          week: 1,
          title: "Private Issue",
          sections: [],
        },
      }),
    });

    assert.equal(meta.isFallback, true);
    assert.equal(meta.ogTitle, "The Offensive Line");
    assert.doesNotMatch(meta.ogTitle + meta.ogDescription, /Private/);
  });

  it("resolves public newsletter index metadata without an issueId", async () => {
    const meta = await resolveShareMetadata({
      newsletterId: "nl-1",
      fetchDoc: makeFetcher({ "newsletters/nl-1": baseNewsletter }),
    });

    assert.equal(meta.isFallback, false);
    assert.equal(meta.kind, "newsletter");
    assert.equal(meta.ogTitle, "Gridiron Gazette — The Offensive Line");
    assert.equal(meta.seasonLabel, "2026 Season");
    assert.equal(meta.canonicalUrl, `${SITE_ORIGIN}/n/nl-1`);
  });

  it("returns safe fallback for invalid IDs or missing docs", async () => {
    const invalid = await resolveShareMetadata({
      newsletterId: "../bad",
      issueId: "not_an_issue",
      fetchDoc: makeFetcher({}),
    });
    assert.equal(invalid.isFallback, true);
    assert.equal(invalid.canonicalUrl, `${SITE_ORIGIN}/`);

    const missing = await resolveShareMetadata({
      newsletterId: "does-not-exist",
      fetchDoc: makeFetcher({}),
    });
    assert.equal(missing.isFallback, true);
    assert.equal(missing.canonicalUrl, `${SITE_ORIGIN}/n/does-not-exist`);
  });
});

describe("buildShareHtml", () => {
  it("renders escaped OG tags, apple-touch-icon, JS redirect, and no meta refresh", () => {
    const html = buildShareHtml({
      meta: {
        isFallback: false,
        kind: "issue",
        ogTitle: 'Week 1: "Rivalry" <Week> & More',
        ogDescription: "A & B <test>",
        canonicalUrl: "https://theoffensiveline.net/n/nl-1/issue/2026_w01",
      },
      ogImageUrl: "https://proxy.example.com/api/og-image?n=nl-1&i=2026_w01",
      ogImageWidth: 1200,
      ogImageHeight: 630,
      shareUrl: "https://proxy.example.com/s/nl-1/2026_w01",
    });

    assert.match(html, /property="og:title" content="Week 1: &quot;Rivalry&quot; &lt;Week&gt; &amp; More"/);
    assert.match(html, /property="og:description" content="A &amp; B &lt;test&gt;"/);
    assert.match(html, /property="og:image" content="https:\/\/proxy\.example\.com\/api\/og-image\?n=nl-1&amp;i=2026_w01"/);
    assert.match(html, /property="og:image:width" content="1200"/);
    assert.match(html, /property="og:image:height" content="630"/);
    assert.match(html, /rel="apple-touch-icon"/);
    assert.match(html, /window\.location\.replace\("https:\/\/theoffensiveline\.net\/n\/nl-1\/issue\/2026_w01"\)/);
    assert.doesNotMatch(html, /http-equiv="refresh"/i);
  });
});

describe("renderOgCardPng", () => {
  it("renders a valid 1200x630 PNG buffer for titled and untitled issues", async () => {
    const titled = await renderOgCardPng({
      isFallback: false,
      kind: "issue",
      newsletterName: "The Offensive Line",
      headline: "Week 12: Thanksgiving Chaos",
      cardHeadline: "Thanksgiving Chaos",
      editionStamp: "WEEK 12 EDITION",
      cardTeaser: "Three massive upsets shook up the playoff race.",
      seasonLabel: "2026 · Week 12",
      editorName: "Trevor",
      ogTitle: "Week 12: Thanksgiving Chaos · The Offensive Line",
      ogDescription: "Three massive upsets shook up the playoff race.",
    });

    assert.ok(Buffer.isBuffer(titled));
    assert.equal(titled.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(titled.readUInt32BE(16), 1200);
    assert.equal(titled.readUInt32BE(20), 630);

    const untitled = await renderOgCardPng({
      isFallback: false,
      kind: "issue",
      newsletterName: "Walter's Picking Newsletter",
      headline: "Week 1",
      cardHeadline: "Week 1 Recap",
      editionStamp: "WEEK 1 EDITION",
      cardTeaser: "Matchups, awards, standings & weekly stats inside.",
      seasonLabel: "2026 · Week 1",
      editorName: "Trevor Martin",
      ogTitle: "Week 1 · Walter's Picking Newsletter",
      ogDescription: "2026 · Week 1",
    });

    assert.ok(Buffer.isBuffer(untitled));
    assert.equal(untitled.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(untitled.readUInt32BE(16), 1200);
    assert.equal(untitled.readUInt32BE(20), 630);
  });
});

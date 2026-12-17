import { buildShareUrl } from "../proxyService";

describe("buildShareUrl", () => {
  it("builds an issue share URL and strips trailing slashes", () => {
    expect(buildShareUrl("https://proxy.example.com/", "nl-1", "2026_w12")).toBe(
      "https://proxy.example.com/s/nl-1/2026_w12"
    );
  });

  it("builds a newsletter share URL when issueId is omitted", () => {
    expect(buildShareUrl("https://share.theoffensiveline.net", "nl-1")).toBe(
      "https://share.theoffensiveline.net/s/nl-1"
    );
  });

  it("encodes path segments safely", () => {
    expect(buildShareUrl("https://proxy.example.com", "a b", "2026_w01")).toBe(
      "https://proxy.example.com/s/a%20b/2026_w01"
    );
  });
});

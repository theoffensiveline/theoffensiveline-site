import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "styled-components";
import { SubmissionsList } from "../SubmissionsList";
import { getSubmissions } from "../../../services/firestoreCrud";
import { submissionReactionTargetId } from "../../../utils/reactionUtils";

jest.mock("../../../services/firestoreCrud", () => ({
  ...jest.requireActual("../../../services/firestoreCrud"),
  getSubmissions: jest.fn(),
}));

const mockGetSubmissions = getSubmissions as jest.MockedFunction<typeof getSubmissions>;

const theme = {
  text: "#111111",
  background: "#ffffff",
  newsBlue: "#1d4ed8",
};

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider theme={theme as any}>
        <SubmissionsList newsletterId="nl-1" issueId="2026_w14" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("SubmissionsList", () => {
  afterEach(() => {
    mockGetSubmissions.mockReset();
  });

  it("renders direct video links (with or without https://) as <video> elements and image links as <img>", async () => {
    mockGetSubmissions.mockResolvedValue([
      {
        id: "sub-video-bare",
        title: "Schemeless Imgur Video",
        text: "i.imgur.com/BTwZVEq.mp4",
        authorUid: "u1",
        authorName: "Trevor",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
      {
        id: "sub-video-https",
        title: "HTTPS Imgur Video",
        text: "https://i.imgur.com/BTwZVEq.mp4",
        authorUid: "u2",
        authorName: "Alex",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
      {
        id: "sub-img",
        title: "Imgur Meme",
        text: "https://i.imgur.com/abc123.png",
        authorUid: "u3",
        authorName: "Sam",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
    ]);

    renderList();

    const bareVideo = await screen.findByLabelText("Schemeless Imgur Video");
    expect(bareVideo.tagName).toBe("VIDEO");
    expect(bareVideo).toHaveAttribute("src", "https://i.imgur.com/BTwZVEq.mp4");
    expect(bareVideo).toHaveAttribute("controls");

    const httpsVideo = screen.getByLabelText("HTTPS Imgur Video");
    expect(httpsVideo.tagName).toBe("VIDEO");
    expect(httpsVideo).toHaveAttribute("src", "https://i.imgur.com/BTwZVEq.mp4");

    const img = screen.getByAltText("Imgur Meme");
    expect(img).toHaveAttribute("src", "https://i.imgur.com/abc123.png");
  });

  it("renders caption text alongside both direct URLs and uploaded base64 image data URLs", async () => {
    const dataUrl = "data:image/webp;base64,UklGRh4AAABXRUJQ";
    mockGetSubmissions.mockResolvedValue([
      {
        id: "sub-caption-url",
        title: "Caption + URL",
        text: "Weekly roast:\nhttps://i.imgur.com/meme.png",
        authorUid: "u1",
        authorName: "Trevor",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
      {
        id: "sub-caption-upload",
        title: "Caption + Upload",
        text: `Screenshot attached\n${dataUrl}`,
        authorUid: "u2",
        authorName: "Anonymous",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
    ]);

    renderList();

    expect(await screen.findByText("Weekly roast:")).toBeInTheDocument();
    expect(screen.getByAltText("Caption + URL")).toHaveAttribute(
      "src",
      "https://i.imgur.com/meme.png"
    );
    expect(screen.getByText("Screenshot attached")).toBeInTheDocument();
    expect(screen.getByAltText("Caption + Upload")).toHaveAttribute("src", dataUrl);
  });

  it("renders a ReactionBar per submission keyed by sub:{submissionId} when reactions are provided", async () => {
    mockGetSubmissions.mockResolvedValue([
      {
        id: "sub-1",
        title: "Hot Take",
        text: "Drafting a kicker round 1",
        authorUid: "u1",
        authorName: "Trevor",
        season: 2026,
        week: 14,
        leagueId: "l1",
        createdAt: {} as any,
      },
    ]);

    const onToggle = jest.fn();
    const onSignIn = jest.fn().mockResolvedValue(undefined);
    const bySection = new Map([
      [
        submissionReactionTargetId("sub-1"),
        [
          {
            emoji: "🤡",
            count: 1,
            reactedByMe: false,
            users: [{ uid: "u2", userName: "Alex" }],
          },
        ],
      ],
    ]);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <ThemeProvider theme={theme as any}>
          <SubmissionsList
            newsletterId="nl-1"
            issueId="2026_w14"
            reactions={{
              bySection,
              currentUid: "u1",
              isSignedIn: true,
              onToggle,
              onSignIn,
            }}
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    const clownBtn = await screen.findByRole("button", { name: /Clown reaction, 1: Alex/i });
    fireEvent.click(clownBtn);
    expect(onToggle).toHaveBeenCalledWith("sub:sub-1", "🤡");
  });

  it("omits hidden submissions and returns nothing if all submissions are hidden", async () => {
    mockGetSubmissions.mockResolvedValue([
      {
        id: "visible-1",
        title: "Visible",
        text: "Visible blurb",
        authorUid: "u1",
        authorName: "Alex",
        season: 2026,
        week: 14,
        leagueId: "lg-1",
        createdAt: { seconds: 100, nanoseconds: 0 } as any,
      },
      {
        id: "hidden-1",
        title: "Hidden",
        text: "Hidden blurb",
        authorUid: "u2",
        authorName: "Sam",
        season: 2026,
        week: 14,
        leagueId: "lg-1",
        createdAt: { seconds: 200, nanoseconds: 0 } as any,
        hidden: true,
      },
    ]);

    renderList();
    expect(await screen.findByText("Visible blurb")).toBeInTheDocument();
    expect(screen.queryByText("Hidden blurb")).not.toBeInTheDocument();

    mockGetSubmissions.mockResolvedValue([
      {
        id: "hidden-only",
        title: "Hidden only",
        text: "Should stay hidden",
        authorUid: "u2",
        authorName: "Sam",
        season: 2026,
        week: 14,
        leagueId: "lg-1",
        createdAt: { seconds: 200, nanoseconds: 0 } as any,
        hidden: true,
      },
    ]);

    const { container } = renderList();
    await waitFor(() => expect(mockGetSubmissions).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });

  it("orders visible submissions by sortOrder before unordered items", async () => {
    mockGetSubmissions.mockResolvedValue([
      {
        id: "chronological",
        title: "",
        text: "First submitted, unordered",
        authorUid: "u1",
        authorName: "Alex",
        season: 2026,
        week: 14,
        leagueId: "lg-1",
        createdAt: { seconds: 100, nanoseconds: 0 } as any,
      },
      {
        id: "pinned",
        title: "",
        text: "Pinned to top",
        authorUid: "u2",
        authorName: "Sam",
        season: 2026,
        week: 14,
        leagueId: "lg-1",
        createdAt: { seconds: 200, nanoseconds: 0 } as any,
        sortOrder: 0,
      },
    ]);

    renderList();
    const pinned = await screen.findByText("Pinned to top");
    const chronological = screen.getByText("First submitted, unordered");
    expect(
      pinned.compareDocumentPosition(chronological) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { RichTextEditor, RichTextView } from "../RichText";
import * as submissionUtils from "../../../utils/submissionUtils";

jest.mock("../../../utils/submissionUtils", () => {
  const actual = jest.requireActual("../../../utils/submissionUtils");
  return {
    ...actual,
    compressImageToDataUrl: jest.fn(),
  };
});

const testTheme = {
  text: "#111111",
  neutral1: "#333333",
  neutral2: "#666666",
  neutral3: "#999999",
  background: "#ffffff",
  componentBackground: "#f7f7f7",
  primary: "#2563eb",
};

const mockCompressImage = submissionUtils.compressImageToDataUrl as jest.Mock;

function hasImageWithSrc(doc: any, expectedSrc: string): boolean {
  if (!doc || typeof doc !== "object") return false;
  if (doc.type === "image" && doc.attrs?.src === expectedSrc) return true;
  if (Array.isArray(doc.content)) {
    return doc.content.some((child: any) => hasImageWithSrc(child, expectedSrc));
  }
  return false;
}

function hasTweetNode(doc: any, expectedTweetId: string, expectedUrl: string): boolean {
  if (!doc || typeof doc !== "object") return false;
  if (
    doc.type === "tweet" &&
    doc.attrs?.tweetId === expectedTweetId &&
    doc.attrs?.url === expectedUrl
  ) {
    return true;
  }
  if (Array.isArray(doc.content)) {
    return doc.content.some((child: any) => hasTweetNode(child, expectedTweetId, expectedUrl));
  }
  return false;
}

const mockCreateTweet = jest.fn();

describe("RichTextEditor & RichTextView", () => {
  const originalTwttr = window.twttr;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateTweet.mockImplementation(async () => document.createElement("div"));
    window.twttr = {
      widgets: {
        createTweet: mockCreateTweet,
      },
    };
  });

  afterEach(() => {
    window.twttr = originalTwttr;
    jest.restoreAllMocks();
  });

  it("uploads an image selected via file picker, compresses it, and inserts it into the doc", async () => {
    const dataUrl = "data:image/jpeg;base64,ZmFrZQ==";
    mockCompressImage.mockResolvedValue(dataUrl);
    const handleChange = jest.fn();

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    expect(screen.getByRole("button", { name: "Upload image" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Image URL" })).toBeInTheDocument();

    const fileInput = screen.getByLabelText("Upload image file") as HTMLInputElement;
    const file = new File(["img-bytes"], "meme.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() =>
      expect(mockCompressImage).toHaveBeenCalledWith(file, {
        maxDimension: 1200,
        maxDataUrlLength: 220_000,
      })
    );

    await waitFor(() => {
      const calls = handleChange.mock.calls.map((c) => c[0]);
      expect(calls.some((doc) => hasImageWithSrc(doc, dataUrl))).toBe(true);
    });
  });

  it("accepts dropped image files and inserts the compressed image", async () => {
    const dataUrl = "data:image/jpeg;base64,ZHJvcA==";
    mockCompressImage.mockResolvedValue(dataUrl);
    const handleChange = jest.fn();

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    const file = new File(["drop-bytes"], "chart.jpg", { type: "image/jpeg" });
    fireEvent.drop(screen.getByTestId("rich-text-frame"), {
      dataTransfer: {
        files: [file],
        types: ["Files"],
      },
    });

    await waitFor(() => expect(mockCompressImage).toHaveBeenCalledWith(file, expect.any(Object)));
    await waitFor(() => {
      const calls = handleChange.mock.calls.map((c) => c[0]);
      expect(calls.some((doc) => hasImageWithSrc(doc, dataUrl))).toBe(true);
    });
  });

  it("pastes clipboard image files and inserts the compressed image", async () => {
    const dataUrl = "data:image/jpeg;base64,cGFzdGU=";
    mockCompressImage.mockResolvedValue(dataUrl);
    const handleChange = jest.fn();

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    const proseMirror = screen.getByRole("textbox", { name: "Section editor" });

    const file = new File(["paste-bytes"], "screenshot.png", { type: "image/png" });
    fireEvent.paste(proseMirror, {
      clipboardData: {
        files: [file],
        getData: () => "",
      },
    });

    await waitFor(() => expect(mockCompressImage).toHaveBeenCalledWith(file, expect.any(Object)));
    await waitFor(() => {
      const calls = handleChange.mock.calls.map((c) => c[0]);
      expect(calls.some((doc) => hasImageWithSrc(doc, dataUrl))).toBe(true);
    });
  });

  it("shows an error alert when a non-image file is dropped or compression fails", async () => {
    mockCompressImage.mockRejectedValue(new Error("Image is still too large after compression."));
    const handleChange = jest.fn();

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    const fileInput = screen.getByLabelText("Upload image file") as HTMLInputElement;
    const badFile = new File(["text"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Please select an image file.");

    const bigImg = new File(["img"], "huge.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [bigImg] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Image is still too large after compression."
    );
  });

  it("renders uploaded base64 data URLs inside RichTextView", async () => {
    const dataUrl = "data:image/jpeg;base64,dmlldw==";
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: dataUrl }] }],
    };

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextView content={doc} />
      </ThemeProvider>
    );

    const img = await screen.findByRole("img");
    expect(img).toHaveAttribute("src", dataUrl);
  });

  it("pastes a bare tweet URL into RichTextEditor as a tweet node", async () => {
    const tweetUrl = "https://x.com/user/status/123456789?s=20";
    const handleChange = jest.fn();

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    const proseMirror = screen.getByRole("textbox", { name: "Section editor" });
    fireEvent.paste(proseMirror, {
      clipboardData: {
        files: [],
        getData: (type: string) => (type === "text/plain" ? tweetUrl : ""),
      },
    });

    await waitFor(() => {
      const calls = handleChange.mock.calls.map((c) => c[0]);
      expect(calls.some((doc) => hasTweetNode(doc, "123456789", tweetUrl))).toBe(true);
    });
    expect(screen.getByTestId("tweet-embed-123456789")).toBeInTheDocument();
  });

  it("inserts a tweet via toolbar button and rejects invalid URLs", async () => {
    const validUrl = "https://x.com/nfl/status/987654321";
    const handleChange = jest.fn();
    const promptSpy = jest.spyOn(window, "prompt");

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextEditor content={undefined} onChange={handleChange} />
      </ThemeProvider>
    );

    const tweetBtn = screen.getByRole("button", { name: "Tweet" });

    promptSpy.mockReturnValueOnce("https://example.com/not-a-tweet");
    fireEvent.click(tweetBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please enter a valid X/Twitter post URL."
    );

    promptSpy.mockReturnValueOnce(validUrl);
    fireEvent.click(tweetBtn);
    await waitFor(() => {
      const calls = handleChange.mock.calls.map((c) => c[0]);
      expect(calls.some((doc) => hasTweetNode(doc, "987654321", validUrl))).toBe(true);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("retroactively upgrades auto-linked bare tweet URLs (including trailing space and hardBreak) in RichTextView", async () => {
    const tweetUrl1 = "https://x.com/user/status/111222333";
    const tweetUrl2 = "https://x.com/user/status/444555666";
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: tweetUrl1,
              marks: [{ type: "link", attrs: { href: tweetUrl1 } }],
            },
            { type: "text", text: " " },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Look at this:" },
            { type: "hardBreak" },
            {
              type: "text",
              text: tweetUrl2,
              marks: [{ type: "link", attrs: { href: tweetUrl2 } }],
            },
          ],
        },
      ],
    };

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextView content={doc} />
      </ThemeProvider>
    );

    await waitFor(() =>
      expect(mockCreateTweet).toHaveBeenCalledWith("111222333", expect.any(HTMLElement), {
        theme: "light",
      })
    );
    await waitFor(() =>
      expect(mockCreateTweet).toHaveBeenCalledWith("444555666", expect.any(HTMLElement), {
        theme: "light",
      })
    );
    expect(screen.getByTestId("tweet-embed-111222333")).toBeInTheDocument();
    expect(screen.getByTestId("tweet-embed-444555666")).toBeInTheDocument();
    expect(screen.getByText("Look at this:")).toBeInTheDocument();
  });

  it("keeps inline tweet links inside prose sentences as plain anchor links", async () => {
    const tweetUrl = "https://x.com/user/status/123";
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "After " },
            {
              type: "text",
              text: "this tweet",
              marks: [{ type: "link", attrs: { href: tweetUrl } }],
            },
            { type: "text", text: ", chaos ensued" },
          ],
        },
      ],
    };

    render(
      <ThemeProvider theme={testTheme as any}>
        <RichTextView content={doc} />
      </ThemeProvider>
    );

    const link = await screen.findByRole("link", { name: "this tweet" });
    expect(link).toHaveAttribute("href", tweetUrl);
    expect(screen.queryByTestId("tweet-embed-123")).not.toBeInTheDocument();
    expect(mockCreateTweet).not.toHaveBeenCalled();
  });
});

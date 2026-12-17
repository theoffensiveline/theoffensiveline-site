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

describe("RichTextEditor & RichTextView", () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
});

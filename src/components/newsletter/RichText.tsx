/**
 * Tiptap wrappers (#84): RichTextEditor for the builder, RichTextView for
 * rendering published content. Content is stored as Tiptap JSON on the issue
 * doc — never HTML, so nothing is ever dangerouslySetInnerHTML'd.
 */
import React from "react";
import styled from "styled-components";
import {
  useEditor,
  EditorContent,
  Node,
  mergeAttributes,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import {
  compressImageToDataUrl,
  getImageUrl,
  getTweetId,
  getVideoUrl,
  isBareUrl,
  isImageDataUrl,
} from "../../utils/submissionUtils";
import { TweetEmbed } from "./TweetEmbed";

type TiptapDoc = Record<string, unknown>;

const EMPTY_DOC: TiptapDoc = { type: "doc", content: [{ type: "paragraph" }] };

const Video = Node.create({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: 'video[src]:not([src^="data:"])' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "video",
      mergeAttributes({ controls: "", playsinline: "", preload: "metadata" }, HTMLAttributes),
    ];
  },
});

function normalizeTweetAttrs(
  rawTweetId: unknown,
  rawUrl: unknown
): { tweetId: string | null; safeUrl: string } {
  const tweetId = typeof rawTweetId === "string" && /^\d+$/.test(rawTweetId) ? rawTweetId : null;
  const safeUrl =
    typeof rawUrl === "string" && getTweetId(rawUrl)
      ? rawUrl.trim()
      : tweetId
        ? `https://x.com/i/status/${tweetId}`
        : "";
  return { tweetId, safeUrl };
}

function TweetNodeView({ node, selected }: NodeViewProps): React.ReactElement {
  const { tweetId, safeUrl } = normalizeTweetAttrs(node.attrs.tweetId, node.attrs.url);
  return (
    <NodeViewWrapper
      data-tweet-node=""
      className={selected ? "ProseMirror-selectednode" : undefined}
      contentEditable={false}
    >
      {tweetId ? <TweetEmbed tweetId={tweetId} url={safeUrl} /> : null}
    </NodeViewWrapper>
  );
}

const Tweet = Node.create({
  name: "tweet",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      tweetId: { default: null },
      url: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-tweet-node][data-tweet-id]",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const { tweetId, safeUrl } = normalizeTweetAttrs(
            el.getAttribute("data-tweet-id"),
            el.getAttribute("data-tweet-url")
          );
          if (!tweetId) return false;
          return { tweetId, url: safeUrl };
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const { tweetId, safeUrl } = normalizeTweetAttrs(HTMLAttributes.tweetId, HTMLAttributes.url);
    if (!tweetId) {
      return ["div", { "data-tweet-node": "" }];
    }
    return [
      "div",
      mergeAttributes({
        "data-tweet-node": "",
        "data-tweet-id": tweetId,
        "data-tweet-url": safeUrl,
      }),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TweetNodeView);
  },
});

interface TiptapMark {
  type?: string;
  attrs?: { href?: string };
}

interface TiptapNode {
  type?: string;
  text?: string;
  attrs?: { src?: string };
  marks?: TiptapMark[];
  content?: TiptapNode[];
}

function classifyMediaLine(inlineNodes: TiptapNode[]): TiptapDoc | null {
  if (inlineNodes.length === 0 || inlineNodes.some((c) => c.type !== "text")) {
    return null;
  }
  const lineText = inlineNodes
    .map((c) => c.text ?? "")
    .join("")
    .trim();
  if (!lineText) return null;

  const imageUrl = getImageUrl(lineText) ?? (isImageDataUrl(lineText) ? lineText : null);
  if (imageUrl) {
    return { type: "image", attrs: { src: imageUrl } };
  }
  const videoUrl = getVideoUrl(lineText);
  if (videoUrl) {
    return { type: "video", attrs: { src: videoUrl } };
  }
  const tweetId = getTweetId(lineText);
  if (tweetId) {
    return { type: "tweet", attrs: { tweetId, url: lineText } };
  }

  // Handle display-shortened bare tweet links (e.g. "x.com/user/status/123" linked to https://x.com/...)
  // while leaving custom prose links like "this tweet" untouched.
  const nonEmptyNodes = inlineNodes.filter((c) => (c.text ?? "").trim().length > 0);
  if (nonEmptyNodes.length > 0) {
    const firstHref =
      nonEmptyNodes[0].marks?.length === 1 && nonEmptyNodes[0].marks[0].type === "link"
        ? nonEmptyNodes[0].marks[0].attrs?.href
        : undefined;
    const allShareLink =
      typeof firstHref === "string" &&
      nonEmptyNodes.every(
        (c) =>
          c.marks?.length === 1 &&
          c.marks[0].type === "link" &&
          c.marks[0].attrs?.href === firstHref
      );
    if (allShareLink) {
      const hrefTweetId = getTweetId(firstHref);
      const withoutScheme = lineText.replace(/^https?:\/\//i, "");
      if (hrefTweetId && /^(?:www\.|mobile\.)?(?:twitter\.com|x\.com)\/\S+$/i.test(withoutScheme)) {
        return { type: "tweet", attrs: { tweetId: hrefTweetId, url: firstHref.trim() } };
      }
    }
  }

  return null;
}

/**
 * Rewrites paragraphs (or hardBreak-separated lines within a paragraph) that
 * contain nothing but a bare image, video, or tweet URL into media/tweet nodes
 * — same contract as submission text (#submit). Also upgrades image/video nodes
 * whose `src` is a video or tweet URL.
 */
function withMediaNodes(doc: TiptapDoc): TiptapDoc {
  const content = doc.content;
  if (!Array.isArray(content)) return doc;
  let changed = false;
  const next = content.flatMap((node) => {
    const n = node as TiptapNode;
    if ((n.type === "image" || n.type === "video") && n.attrs?.src) {
      const tweetId = getTweetId(n.attrs.src);
      if (tweetId) {
        changed = true;
        return [{ type: "tweet", attrs: { tweetId, url: n.attrs.src.trim() } }];
      }
      if (n.type === "image") {
        const videoUrl = getVideoUrl(n.attrs.src);
        if (videoUrl) {
          changed = true;
          return [{ type: "video", attrs: { src: videoUrl } }];
        }
      }
      return [node];
    }
    if (n.type === "paragraph" && Array.isArray(n.content)) {
      const segments: TiptapNode[][] = [[]];
      for (const child of n.content) {
        if (child.type === "hardBreak") {
          segments.push([]);
        } else {
          segments[segments.length - 1].push(child);
        }
      }
      const classified = segments.map((seg) => classifyMediaLine(seg));
      if (!classified.some(Boolean)) return [node];

      changed = true;
      const out: unknown[] = [];
      let proseSegments: TiptapNode[][] = [];

      const flushProse = () => {
        if (proseSegments.length === 0) return;
        const joined: TiptapNode[] = [];
        proseSegments.forEach((seg, idx) => {
          if (idx > 0) joined.push({ type: "hardBreak" });
          joined.push(...seg);
        });
        out.push({ ...n, content: joined });
        proseSegments = [];
      };

      segments.forEach((seg, idx) => {
        const mediaNode = classified[idx];
        if (mediaNode) {
          flushProse();
          out.push(mediaNode);
        } else if (seg.length > 0) {
          proseSegments.push(seg);
        }
      });
      flushProse();
      return out;
    }
    return [node];
  });
  return changed ? { ...doc, content: next } : doc;
}

const UploadError = styled.div`
  padding: 6px 10px;
  font-size: 12px;
  color: #d93025;
  border-top: 1px solid ${({ theme }: any) => theme.neutral3}44;
`;

const HiddenFileInput = styled.input`
  display: none;
`;

const EditorFrame = styled.div<{ $dragging?: boolean }>`
  border: 1px solid
    ${({ theme, $dragging }: any) =>
      $dragging ? theme.primary || "#2563eb" : `${theme.neutral3}66`};
  border-radius: 8px;
  background-color: ${({ theme }: any) => theme.background};

  .ProseMirror {
    min-height: 90px;
    padding: 10px 14px;
    outline: none;
    color: ${({ theme }: any) => theme.text};
    font-size: 15px;
    line-height: 1.5;

    p {
      margin: 0 0 0.6em;
    }

    a {
      color: ${({ theme }: any) => theme.newsBlue};
    }

    img,
    video {
      display: block;
      max-width: 100%;
      border-radius: 8px;
      margin: 0.4em 0;

      &.ProseMirror-selectednode {
        outline: 2px solid ${({ theme }: any) => theme.newsBlue};
      }
    }

    [data-tweet-node] {
      margin: 0.6em 0;

      &.ProseMirror-selectednode {
        outline: 2px solid ${({ theme }: any) => theme.newsBlue};
        border-radius: 12px;
      }
    }
  }
`;

const Toolbar = styled.div`
  display: flex;
  gap: 4px;
  padding: 6px 8px;
  border-bottom: 1px solid ${({ theme }: any) => theme.neutral3}44;
`;

const ToolButton = styled.button<{ $active?: boolean }>`
  background: ${({ theme, $active }: any) => ($active ? `${theme.newsBlue}22` : "none")};
  border: none;
  border-radius: 4px;
  color: ${({ theme }: any) => theme.text};
  font-size: 13px;
  padding: 4px 8px;
  cursor: pointer;

  &:hover {
    background: ${({ theme }: any) => theme.newsBlue}22;
  }
`;

const ViewBody = styled.div`
  text-align: left;
  color: ${({ theme }: any) => theme.text};
  font-size: 15px;
  line-height: 1.55;

  .ProseMirror {
    outline: none;

    p {
      margin: 0 0 0.6em;
    }

    a {
      color: ${({ theme }: any) => theme.newsBlue};
    }

    img,
    video {
      display: block;
      max-width: 100%;
      border-radius: 8px;
      margin: 0.4em 0;
    }

    [data-tweet-node] {
      margin: 0.6em 0;
    }
  }
`;

const extensions = [
  StarterKit,
  Link.configure({ openOnClick: false }),
  Image.configure({ allowBase64: true }),
  Video,
  Tweet,
];

function getClipboardImageFile(clipboardData: DataTransfer | null | undefined): File | null {
  if (!clipboardData) return null;
  if (clipboardData.files && clipboardData.files.length > 0) {
    const match = Array.from(clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (match) return match;
  }
  if (clipboardData.items) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  return null;
}

function getDraggedImageFile(dataTransfer: DataTransfer | null | undefined): File | null {
  if (!dataTransfer?.files || dataTransfer.files.length === 0) return null;
  return Array.from(dataTransfer.files).find((f) => f.type.startsWith("image/")) ?? null;
}

interface RichTextEditorProps {
  content: TiptapDoc | undefined;
  onChange: (doc: TiptapDoc) => void;
  disabled?: boolean;
}

export function RichTextEditor({
  content,
  onChange,
  disabled = false,
}: RichTextEditorProps): React.ReactElement {
  const [dragging, setDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const dragDepthRef = React.useRef(0);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const editorRef = React.useRef<ReturnType<typeof useEditor> | null>(null);
  const disabledRef = React.useRef(disabled);
  disabledRef.current = disabled;

  const insertImageFile = React.useCallback(async (file: File) => {
    const currentEditor = editorRef.current;
    if (disabledRef.current || !currentEditor) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please select an image file.");
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDimension: 1200,
        maxDataUrlLength: 220_000,
      });
      currentEditor.chain().focus().setImage({ src: dataUrl }).run();
    } catch (err) {
      setUploadError(
        err instanceof Error && err.message ? err.message : "Could not process image."
      );
    } finally {
      setUploading(false);
    }
  }, []);

  const insertImageFileRef = React.useRef(insertImageFile);
  insertImageFileRef.current = insertImageFile;

  const editor = useEditor({
    extensions,
    content: withMediaNodes(content ?? EMPTY_DOC),
    editable: !disabled,
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as TiptapDoc),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": "Section editor",
      },
      /*
       * Handle dropped image files, clipboard image files, and bare image/video
       * URLs at the cursor. Anything else falls through to ProseMirror defaults.
       */
      handleDrop: (_view, event, _slice, moved) => {
        dragDepthRef.current = 0;
        setDragging(false);
        if (moved || disabledRef.current) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        event.preventDefault();
        const imageFile = getDraggedImageFile(event.dataTransfer);
        if (!imageFile) {
          setUploadError("Please select an image file.");
          return true;
        }
        void insertImageFileRef.current(imageFile);
        return true;
      },
      handlePaste: (view, event) => {
        if (!disabledRef.current) {
          const imageFile = getClipboardImageFile(event.clipboardData);
          if (imageFile) {
            event.preventDefault();
            void insertImageFileRef.current(imageFile);
            return true;
          }
        }
        const text = event.clipboardData?.getData("text/plain").trim() ?? "";
        const imageUrl = getImageUrl(text);
        if (imageUrl) {
          const node = view.state.schema.nodes.image.create({ src: imageUrl });
          view.dispatch(view.state.tr.replaceSelectionWith(node));
          return true;
        }
        const videoUrl = getVideoUrl(text);
        if (videoUrl) {
          const node = view.state.schema.nodes.video.create({ src: videoUrl });
          view.dispatch(view.state.tr.replaceSelectionWith(node));
          return true;
        }
        const tweetId = getTweetId(text);
        if (tweetId) {
          if (!view.state.selection.empty) {
            const selectedText = view.state.doc
              .textBetween(view.state.selection.from, view.state.selection.to, " ")
              .trim();
            if (selectedText.length > 0 && !isBareUrl(selectedText) && !getTweetId(selectedText)) {
              return false;
            }
          }
          const node = view.state.schema.nodes.tweet.create({ tweetId, url: text });
          view.dispatch(view.state.tr.replaceSelectionWith(node));
          return true;
        }
        return false;
      },
    },
  });

  // useEditor only reads `editable` at mount, so publish → revert-to-draft
  // left the content permanently read-only (the toolbar and title input
  // recovered, the ProseMirror body didn't). Keep it in sync.
  React.useEffect(() => {
    if (editor) editor.setEditable(!disabled);
  }, [editor, disabled]);

  const setLink = () => {
    if (!editor) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL", previous ?? "https://");
    if (url === null) return;
    if (url === "") {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const tweetId = getTweetId(url);
    if (tweetId && editor.state.selection.empty && !editor.isActive("link")) {
      editor
        .chain()
        .focus()
        .insertContent({ type: "tweet", attrs: { tweetId, url: url.trim() } })
        .run();
      return;
    }
    editor.chain().focus().setLink({ href: url }).run();
  };

  const setImage = () => {
    if (!editor) return;
    const url = window.prompt("Image URL", "https://");
    if (url === null || url.trim() === "") return;
    const tweetId = getTweetId(url);
    if (tweetId) {
      editor
        .chain()
        .focus()
        .insertContent({ type: "tweet", attrs: { tweetId, url: url.trim() } })
        .run();
      return;
    }
    const videoUrl = getVideoUrl(url);
    if (videoUrl) {
      editor
        .chain()
        .focus()
        .insertContent({ type: "video", attrs: { src: videoUrl } })
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .setImage({ src: getImageUrl(url) ?? url.trim() })
      .run();
  };

  const setVideo = () => {
    if (!editor) return;
    const url = window.prompt("Video URL", "https://");
    if (url === null || url.trim() === "") return;
    const tweetId = getTweetId(url);
    if (tweetId) {
      editor
        .chain()
        .focus()
        .insertContent({ type: "tweet", attrs: { tweetId, url: url.trim() } })
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({ type: "video", attrs: { src: getVideoUrl(url) ?? url.trim() } })
      .run();
  };

  const setTweet = () => {
    if (!editor) return;
    const url = window.prompt("Tweet URL", "https://");
    if (url === null || url.trim() === "") return;
    const tweetId = getTweetId(url);
    if (!tweetId) {
      setUploadError("Please enter a valid X/Twitter post URL.");
      return;
    }
    setUploadError(null);
    editor
      .chain()
      .focus()
      .insertContent({ type: "tweet", attrs: { tweetId, url: url.trim() } })
      .run();
  };

  editorRef.current = editor;

  function handleDragEnter(e: React.DragEvent): void {
    if (disabled) return;
    if (e.dataTransfer?.types?.includes("Files")) {
      dragDepthRef.current += 1;
      setDragging(true);
    }
  }

  function handleDragOver(e: React.DragEvent): void {
    if (!disabled && e.dataTransfer?.types?.includes("Files")) {
      e.preventDefault();
    }
  }

  function handleDragLeave(): void {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  }

  function handleDrop(e: React.DragEvent): void {
    dragDepthRef.current = 0;
    setDragging(false);
    if (disabled || e.defaultPrevented) return;
    if (!e.dataTransfer?.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    const imageFile = getDraggedImageFile(e.dataTransfer);
    if (!imageFile) {
      setUploadError("Please select an image file.");
      return;
    }
    void insertImageFile(imageFile);
  }

  return (
    <EditorFrame
      data-testid="rich-text-frame"
      $dragging={dragging}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <HiddenFileInput
        ref={fileInputRef}
        type="file"
        accept="image/*"
        aria-label="Upload image file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void insertImageFile(file);
        }}
      />
      {!disabled && editor && (
        <Toolbar>
          <ToolButton
            type="button"
            $active={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <b>B</b>
          </ToolButton>
          <ToolButton
            type="button"
            $active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <i>I</i>
          </ToolButton>
          <ToolButton type="button" $active={editor.isActive("link")} onClick={setLink}>
            Link
          </ToolButton>
          <ToolButton
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? "Uploading…" : "Upload image"}
          </ToolButton>
          <ToolButton type="button" onClick={setImage}>
            Image URL
          </ToolButton>
          <ToolButton type="button" onClick={setVideo}>
            Video
          </ToolButton>
          <ToolButton type="button" onClick={setTweet}>
            Tweet
          </ToolButton>
        </Toolbar>
      )}
      <EditorContent editor={editor} />
      {uploadError && <UploadError role="alert">{uploadError}</UploadError>}
    </EditorFrame>
  );
}

/** Read-only render of stored Tiptap JSON. */
export function RichTextView({ content }: { content: TiptapDoc | undefined }): React.ReactElement {
  const editor = useEditor({
    extensions,
    content: withMediaNodes(content ?? EMPTY_DOC),
    editable: false,
  });
  // useEditor only reads `content` at mount — re-sync when a refetch (e.g.
  // window refocus past staleTime) delivers updated commentary, or the view
  // keeps showing the old text until a full reload (#84 swarm review).
  React.useEffect(() => {
    if (editor) editor.commands.setContent(withMediaNodes(content ?? EMPTY_DOC));
  }, [editor, content]);
  return (
    <ViewBody>
      <EditorContent editor={editor} />
    </ViewBody>
  );
}

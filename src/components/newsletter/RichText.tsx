/**
 * Tiptap wrappers (#84): RichTextEditor for the builder, RichTextView for
 * rendering published content. Content is stored as Tiptap JSON on the issue
 * doc — never HTML, so nothing is ever dangerouslySetInnerHTML'd.
 */
import React from "react";
import styled from "styled-components";
import { useEditor, EditorContent, Node, mergeAttributes } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import {
  compressImageToDataUrl,
  getImageUrl,
  getVideoUrl,
  isImageDataUrl,
} from "../../utils/submissionUtils";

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

/**
 * Rewrites paragraphs that contain nothing but a bare image or video URL into
 * image/video nodes — same contract as submission text (#submit). Also upgrades
 * image nodes whose `src` is a video URL into video nodes.
 */
function withMediaNodes(doc: TiptapDoc): TiptapDoc {
  const content = doc.content;
  if (!Array.isArray(content)) return doc;
  let changed = false;
  const next = content.map((node) => {
    const n = node as {
      type?: string;
      attrs?: { src?: string };
      content?: { type?: string; text?: string }[];
    };
    if (n.type === "image" && n.attrs?.src) {
      const videoUrl = getVideoUrl(n.attrs.src);
      if (videoUrl) {
        changed = true;
        return { type: "video", attrs: { src: videoUrl } };
      }
      return node;
    }
    const sole = n.content?.length === 1 ? n.content[0] : undefined;
    if (n.type === "paragraph" && sole?.type === "text" && sole.text) {
      const imageUrl =
        getImageUrl(sole.text) ?? (isImageDataUrl(sole.text.trim()) ? sole.text.trim() : null);
      if (imageUrl) {
        changed = true;
        return { type: "image", attrs: { src: imageUrl } };
      }
      const videoUrl = getVideoUrl(sole.text);
      if (videoUrl) {
        changed = true;
        return { type: "video", attrs: { src: videoUrl } };
      }
    }
    return node;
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
  }
`;

const extensions = [
  StarterKit,
  Link.configure({ openOnClick: false }),
  Image.configure({ allowBase64: true }),
  Video,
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
    } else {
      editor.chain().focus().setLink({ href: url }).run();
    }
  };

  const setImage = () => {
    if (!editor) return;
    const url = window.prompt("Image URL", "https://");
    if (url === null || url.trim() === "") return;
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
    editor
      .chain()
      .focus()
      .insertContent({ type: "video", attrs: { src: getVideoUrl(url) ?? url.trim() } })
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

import React, { useEffect, useState } from "react";
import styled from "styled-components";
import { parseSubmissionBlocks } from "../../utils/submissionUtils";
import { TweetEmbed } from "./TweetEmbed";
import { InstagramEmbed } from "./InstagramEmbed";
import { TikTokEmbed } from "./TikTokEmbed";

const BlocksStack = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ $compact }) => ($compact ? "6px" : "8px")};
`;

const SubmissionBody = styled.div<{ $compact?: boolean }>`
  font-size: ${({ $compact }) => ($compact ? "13.5px" : "15px")};
  line-height: 1.55;
  color: ${({ theme }) => theme.text};
  white-space: pre-wrap;
  word-break: break-word;
`;

const SubmissionImage = styled.img`
  max-width: 100%;
  width: 100%;
  border-radius: 6px;
  display: block;
`;

const SubmissionVideo = styled.video`
  display: block;
  max-width: 100%;
  width: 100%;
  border-radius: 6px;
`;

const MediaErrorNote = styled.div`
  font-size: 12.5px;
  color: ${({ theme }) => theme.text}99;
  border: 1px dashed ${({ theme }) => theme.text}33;
  border-radius: 6px;
  padding: 10px 12px;
  word-break: break-word;
`;

interface ImageWithFallbackProps {
  src: string;
  alt: string;
}

const ImageWithFallback: React.FC<ImageWithFallbackProps> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <MediaErrorNote>
        Image failed to load — check that the URL points directly to an image.
        {/^https?:\/\//i.test(src) && (
          <>
            {" "}
            <a href={src} target="_blank" rel="noreferrer">
              Open link
            </a>
          </>
        )}
      </MediaErrorNote>
    );
  }

  return <SubmissionImage src={src} alt={alt} onError={() => setFailed(true)} />;
};

export interface SubmissionContentProps {
  text: string;
  title?: string;
  compact?: boolean;
  disableSocialEmbeds?: boolean;
}

export function SubmissionContent({
  text,
  title,
  compact = false,
  disableSocialEmbeds = false,
}: SubmissionContentProps): React.ReactElement | null {
  const blocks = parseSubmissionBlocks(text);
  if (blocks.length === 0) return null;

  return (
    <BlocksStack $compact={compact}>
      {blocks.map((block, idx) => {
        switch (block.kind) {
          case "image":
            return (
              <ImageWithFallback
                key={`img-${idx}-${block.src.slice(0, 48)}`}
                src={block.src}
                alt={title || "submission"}
              />
            );
          case "video":
            return (
              <SubmissionVideo
                key={`vid-${idx}-${block.src}`}
                src={block.src}
                aria-label={title || "submission video"}
                controls
                playsInline
                preload="metadata"
              />
            );
          case "tweet":
            return disableSocialEmbeds ? (
              <SubmissionBody key={`tw-${idx}`} $compact={compact}>
                <a href={block.url} target="_blank" rel="noreferrer">
                  {block.url}
                </a>
              </SubmissionBody>
            ) : (
              <TweetEmbed
                key={`tw-${idx}-${block.tweetId}`}
                tweetId={block.tweetId}
                url={block.url}
              />
            );
          case "instagram":
            return disableSocialEmbeds ? (
              <SubmissionBody key={`ig-${idx}`} $compact={compact}>
                <a href={block.url} target="_blank" rel="noreferrer">
                  {block.url}
                </a>
              </SubmissionBody>
            ) : (
              <InstagramEmbed key={`ig-${idx}-${block.url}`} url={block.url} />
            );
          case "tiktok":
            return disableSocialEmbeds ? (
              <SubmissionBody key={`tt-${idx}`} $compact={compact}>
                <a href={block.url} target="_blank" rel="noreferrer">
                  {block.url}
                </a>
              </SubmissionBody>
            ) : (
              <TikTokEmbed key={`tt-${idx}-${block.url}`} url={block.url} />
            );
          case "link":
            return (
              <SubmissionBody key={`lnk-${idx}`} $compact={compact}>
                <a href={block.url} target="_blank" rel="noreferrer">
                  {block.url}
                </a>
              </SubmissionBody>
            );
          case "text":
            return (
              <SubmissionBody key={`txt-${idx}`} $compact={compact}>
                {block.text}
              </SubmissionBody>
            );
          default:
            return null;
        }
      })}
    </BlocksStack>
  );
}

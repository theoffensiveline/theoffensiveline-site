import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { Check, Share } from "lucide-react";

const Button = styled.button<{ $minimal?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: none;
  border: ${({ theme, $minimal }) => ($minimal ? "none" : `1px solid ${theme.newsBlue}66`)};
  color: ${({ theme, $minimal }) => ($minimal ? theme.text : theme.newsBlue)};
  opacity: ${({ $minimal }) => ($minimal ? 0.65 : 1)};
  border-radius: ${({ $minimal }) => ($minimal ? "6px" : "20px")};
  padding: ${({ $minimal }) => ($minimal ? "4px 6px" : "6px 14px")};
  font-family: ${({ $minimal }) => ($minimal ? "inherit" : '"Playfair Display", serif')};
  font-size: 13px;
  font-weight: ${({ $minimal }) => ($minimal ? 500 : 400)};
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    color 0.15s ease;

  &:hover {
    opacity: 1;
    color: ${({ theme, $minimal }) => ($minimal ? theme.newsBlue : theme.newsBlue)};
  }
`;

const CenteredWrap = styled.div`
  display: flex;
  justify-content: center;
  margin-bottom: 8px;
`;

interface ShareButtonProps {
  /** Share-sheet title — defaults to the document title. */
  title?: string;
  /** Optional blurb shown with the link in the share sheet. */
  text?: string;
  /** URL to share — defaults to the current page URL. */
  url?: string;
  /** Center on its own row (newsletter headers) vs. inline with other pill buttons. */
  centered?: boolean;
  /** Quiet borderless variant for editorial top bars. */
  minimal?: boolean;
}

export const ShareButton: React.FC<ShareButtonProps> = ({
  title,
  text,
  url,
  centered,
  minimal,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const handleClick = async () => {
    const shareUrl = url ?? window.location.href;

    // Native share sheet: iOS/Android, plus desktop Safari/Chrome/Edge.
    if (navigator.share) {
      try {
        await navigator.share({ title: title ?? document.title, text, url: shareUrl });
      } catch {
        // Sheet dismissed or share failed — nothing to surface.
      }
      return;
    }

    // No share sheet (e.g. desktop Firefox): copy the link instead.
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link:", shareUrl);
    }
  };

  const button = (
    <Button type="button" $minimal={minimal} onClick={handleClick} aria-label="Share this page">
      {copied ? <Check size={14} /> : <Share size={14} />}
      {copied ? "Link copied" : "Share"}
    </Button>
  );

  return centered ? <CenteredWrap>{button}</CenteredWrap> : button;
};

export default ShareButton;

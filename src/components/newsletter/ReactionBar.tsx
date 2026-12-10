/**
 * ReactionBar — compact Discord-style emoji reaction pills for dynamic
 * newsletter sections and reader submissions.
 *
 * - Signed-in users can toggle multiple curated emojis per target and open
 *   the "+" picker popover to add new reactions.
 * - Signed-out visitors see counts and get an inline sign-in prompt on click.
 * - Hovering/focusing a pill shows who reacted; right-click or touch
 *   long-press opens a "Who reacted" summary popover.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { SmilePlus, X } from "lucide-react";
import {
  CURATED_EMOJI_MAP,
  CURATED_REACTION_EMOJIS,
  formatReactorsTooltip,
  type AggregatedReaction,
} from "../../utils/reactionUtils";

export interface ReactionBarProps {
  sectionId: string;
  reactions: AggregatedReaction[];
  currentUid: string | null;
  isSignedIn: boolean;
  onToggle: (sectionId: string, emoji: string) => void;
  onSignIn: () => Promise<void>;
  /** Optional compact spacing for tighter cards like reader submissions. */
  compact?: boolean;
}

type PopoverKind = "picker" | "signin" | "details" | null;

const Bar = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: ${({ $compact }) => ($compact ? "8px" : "12px")};
  position: relative;
`;

const Tooltip = styled.span`
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  background: ${({ theme }) => theme.text};
  color: ${({ theme }) => theme.background};
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  padding: 4px 8px;
  border-radius: 6px;
  white-space: normal;
  width: max-content;
  max-width: 220px;
  text-align: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.22);
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.12s ease;
  z-index: 25;
`;

const PillWrapper = styled.div`
  position: relative;
  display: inline-flex;

  &:hover ${Tooltip}, &:focus-within ${Tooltip} {
    opacity: 1;
    visibility: visible;
  }
`;

const Pill = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-family: inherit;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  -webkit-touch-callout: none;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
  background: ${({ theme, $active }) =>
    $active ? `${theme.newsBlue}1f` : theme.componentBackground || theme.background};
  border: 1px solid
    ${({ theme, $active }) => ($active ? theme.newsBlue : `${theme.neutral3 || theme.text}44`)};
  color: ${({ theme, $active }) => ($active ? theme.newsBlueDark || theme.newsBlue : theme.text)};
  font-weight: ${({ $active }) => ($active ? 600 : 500)};

  &:hover {
    border-color: ${({ theme }) => theme.newsBlue};
  }
`;

const EmojiGlyph = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  line-height: 1;
`;

const CustomEmojiImg = styled.img`
  width: 15px;
  height: 15px;
  object-fit: contain;
  display: block;
`;

const AddButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 3px 8px;
  border-radius: 999px;
  background: transparent;
  border: 1px dashed ${({ theme }) => `${theme.neutral3 || theme.text}55`};
  color: ${({ theme }) => theme.text};
  opacity: 0.6;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    opacity: 1;
    border-color: ${({ theme }) => theme.newsBlue};
    color: ${({ theme }) => theme.newsBlue};
  }
`;

const Popover = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  max-width: calc(100vw - 32px);
  background: ${({ theme }) => theme.componentBackground || theme.background};
  border: 1px solid ${({ theme }) => `${theme.neutral3 || theme.text}44`};
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
  padding: 8px;
  color: ${({ theme }) => theme.text};
`;

const PickerGrid = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 260px;
`;

const PickerEmojiBtn = styled.button<{ $selected: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  font-size: 18px;
  border-radius: 8px;
  border: 1px solid ${({ theme, $selected }) => ($selected ? theme.newsBlue : "transparent")};
  background: ${({ theme, $selected }) => ($selected ? `${theme.newsBlue}1f` : "transparent")};
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease;

  &:hover {
    background: ${({ theme }) => `${theme.newsBlue}14`};
  }
`;

const SignInCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 190px;
  padding: 2px 4px;
`;

const SignInText = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.text};
  opacity: 0.85;
`;

const SignInActionBtn = styled.button`
  background: ${({ theme }) => theme.newsBlue};
  color: #ffffff;
  border: none;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 12.5px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover:not(:disabled) {
    opacity: 0.9;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const DetailsCard = styled.div`
  min-width: 210px;
  max-width: 300px;
`;

const DetailsHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.text};
`;

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  padding: 2px;
  color: ${({ theme }) => theme.text};
  opacity: 0.6;
  cursor: pointer;

  &:hover {
    opacity: 1;
  }
`;

const DetailsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const DetailRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  line-height: 1.35;
`;

const DetailCount = styled.span`
  font-weight: 600;
  min-width: 14px;
`;

const DetailNames = styled.span`
  opacity: 0.85;
  word-break: break-word;
`;

function renderEmojiGlyph(key: string): React.ReactNode {
  const opt = CURATED_EMOJI_MAP.get(key);
  if (opt?.imageUrl) {
    return <CustomEmojiImg src={opt.imageUrl} alt={opt.label} />;
  }
  return <EmojiGlyph aria-hidden="true">{key}</EmojiGlyph>;
}

export const ReactionBar: React.FC<ReactionBarProps> = ({
  sectionId,
  reactions,
  currentUid,
  isSignedIn,
  onToggle,
  onSignIn,
  compact = false,
}) => {
  const [activePopover, setActivePopover] = useState<PopoverKind>(null);
  const [signingIn, setSigningIn] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const myEmojis = useMemo(
    () => new Set(reactions.filter((r) => r.reactedByMe).map((r) => r.emoji)),
    [reactions]
  );

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!activePopover) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActivePopover(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [activePopover]);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePillTouchStart = () => {
    longPressTriggeredRef.current = false;
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      setActivePopover("details");
    }, 400);
  };

  const handlePillClick = (emoji: string) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (!isSignedIn) {
      setActivePopover((prev) => (prev === "signin" ? null : "signin"));
      return;
    }
    onToggle(sectionId, emoji);
  };

  const handleAddClick = () => {
    if (!isSignedIn) {
      setActivePopover((prev) => (prev === "signin" ? null : "signin"));
      return;
    }
    setActivePopover((prev) => (prev === "picker" ? null : "picker"));
  };

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
      setActivePopover(null);
    } catch {
      /* Auth errors are logged by AuthContext; keep UI responsive. */
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <Bar ref={containerRef} $compact={compact}>
      {reactions.map((r) => {
        const tooltip = formatReactorsTooltip(r.users, currentUid);
        const emojiLabel = CURATED_EMOJI_MAP.get(r.emoji)?.label ?? r.emoji;
        return (
          <PillWrapper key={r.emoji}>
            <Pill
              type="button"
              $active={r.reactedByMe}
              aria-pressed={r.reactedByMe}
              aria-label={`${emojiLabel} reaction, ${r.count}: ${tooltip}`}
              title={tooltip}
              onClick={() => handlePillClick(r.emoji)}
              onContextMenu={(e) => {
                e.preventDefault();
                setActivePopover("details");
              }}
              onTouchStart={handlePillTouchStart}
              onTouchEnd={clearLongPressTimer}
              onTouchMove={clearLongPressTimer}
              onTouchCancel={clearLongPressTimer}
            >
              {renderEmojiGlyph(r.emoji)}
              <span>{r.count}</span>
            </Pill>
            {tooltip && activePopover !== "details" && <Tooltip role="tooltip">{tooltip}</Tooltip>}
          </PillWrapper>
        );
      })}

      <AddButton
        type="button"
        aria-label="Add reaction"
        aria-expanded={activePopover === "picker"}
        title="Add reaction"
        onClick={handleAddClick}
      >
        <SmilePlus size={14} />
      </AddButton>

      {activePopover === "picker" && (
        <Popover role="dialog" aria-label="Add reaction">
          <PickerGrid>
            {CURATED_REACTION_EMOJIS.map((opt) => {
              const selected = myEmojis.has(opt.key);
              return (
                <PickerEmojiBtn
                  key={opt.key}
                  type="button"
                  $selected={selected}
                  aria-label={opt.label}
                  aria-pressed={selected}
                  title={opt.label}
                  onClick={() => {
                    onToggle(sectionId, opt.key);
                    setActivePopover(null);
                  }}
                >
                  {opt.imageUrl ? <CustomEmojiImg src={opt.imageUrl} alt={opt.label} /> : opt.key}
                </PickerEmojiBtn>
              );
            })}
          </PickerGrid>
        </Popover>
      )}

      {activePopover === "signin" && (
        <Popover role="dialog" aria-label="Sign in to react">
          <SignInCard>
            <SignInText>Sign in to react</SignInText>
            <SignInActionBtn type="button" disabled={signingIn} onClick={handleSignInClick}>
              {signingIn ? "Signing in…" : "Sign in with Google"}
            </SignInActionBtn>
          </SignInCard>
        </Popover>
      )}

      {activePopover === "details" && reactions.length > 0 && (
        <Popover role="dialog" aria-label="Who reacted">
          <DetailsCard>
            <DetailsHeader>
              <span>Who reacted</span>
              <CloseBtn type="button" aria-label="Close" onClick={() => setActivePopover(null)}>
                <X size={14} />
              </CloseBtn>
            </DetailsHeader>
            <DetailsList>
              {reactions.map((r) => (
                <DetailRow key={r.emoji}>
                  {renderEmojiGlyph(r.emoji)}
                  <DetailCount>{r.count}</DetailCount>
                  <DetailNames>{formatReactorsTooltip(r.users, currentUid, 20)}</DetailNames>
                </DetailRow>
              ))}
            </DetailsList>
          </DetailsCard>
        </Popover>
      )}
    </Bar>
  );
};

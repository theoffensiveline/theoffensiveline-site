/*
 * NewsletterSubmit (#submit) — let any authenticated user append a short blurb,
 * image, or supported social embed to a league's weekly newsletter issue.
 *
 * Flow: the user can arrive via `/newsletter-submit/:leagueId` or `/newsletter-submit`,
 * pick among any of their visible newsletters that have member submissions enabled
 * (when they have more than one), and pick a week (defaulting to the next issue
 * or current NFL week). Submissions are stored in
 * `/newsletters/{id}/issues/{season}_w{NN}/submissions/` and render at the bottom
 * of that issue via the shared SubmissionContent renderer.
 *
 * The legacy Submit.jsx / /submit/:leagueId route still exists but is no
 * longer linked — the `submit` feature flag always points here.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import FormControlLabel from "@mui/material/FormControlLabel";
import Checkbox from "@mui/material/Checkbox";
import { styled, useTheme } from "styled-components";
import { useAuth } from "../contexts/AuthContext";
import { useFeedSources } from "../hooks/useFeedData";
import { useNewsletterDoc } from "../hooks/useNewsletterDoc";
import {
  buildSubmittableNewsletters,
  resolveInitialSubmitNewsletterId,
  type SubmittableNewsletter,
} from "../utils/newsletterSubmitHelpers";
import {
  getNewslettersForLeague,
  getIssuesForLeague,
  addSubmission,
  getSubmissions,
  updateSubmission,
  deleteSubmission,
  issueDocId,
} from "../services/firestoreCrud";
import { getNflState } from "../utils/api/FantasyAPI";
import { getSelectedNewsletterId } from "../utils/selectedNewsletter";
import { isIssueLive } from "../utils/issueSchedule";
import {
  composeSubmissionText,
  compressImageToDataUrl,
  findUnembeddableBareLinks,
  getImageUrl,
  getVideoUrl,
  isImageDataUrl,
  isTikTokUrl,
  parseSubmissionBlocks,
  resolveTikTokUrl,
  splitSubmissionForEdit,
  type SubmissionBlock,
} from "../utils/submissionUtils";
import { SubmissionContent } from "../components/newsletter/SubmissionContent";
import CustomConfirm from "../components/shared/CustomConfirm";
import type { NewsletterDoc } from "../types/firestore";
import { IssuePage, Centered } from "../components/newsletter/pageStyles";

const MAX_WEEK = 18;

const FormCard = styled(Box)`
  background: ${({ theme }) => theme.componentBackground};
  border: 1px solid ${({ theme }) => theme.neutral3}33;
  color: ${({ theme }) => theme.text};
  max-width: 560px;
  margin: 16px auto 40px;
  padding: 24px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);

  h2 {
    color: ${({ theme }) => theme.text};
    margin: 0 0 4px;
  }

  .subtitle {
    color: ${({ theme }) => theme.text}99;
    font-size: 0.85rem;
    margin: 0 0 16px;
  }

  .MuiInputLabel-root {
    color: ${({ theme }) => theme.text}99;

    &.Mui-focused {
      color: ${({ theme }) => theme.newsBlue};
    }
  }

  .MuiOutlinedInput-root {
    color: ${({ theme }) => theme.text};

    .MuiOutlinedInput-notchedOutline {
      border-color: ${({ theme }) => theme.text}33;
    }

    &:hover .MuiOutlinedInput-notchedOutline {
      border-color: ${({ theme }) => theme.text}66;
    }

    &.Mui-focused .MuiOutlinedInput-notchedOutline {
      border-color: ${({ theme }) => theme.newsBlue};
    }
  }

  .MuiSelect-icon {
    color: ${({ theme }) => theme.text}99;
  }

  .MuiFormHelperText-root {
    color: ${({ theme }) => theme.text}99;
    margin-left: 2px;
  }

  .MuiCheckbox-root {
    color: ${({ theme }) => theme.text}99;

    &.Mui-checked {
      color: ${({ theme }) => theme.newsBlue};
    }
  }

  .MuiFormControlLabel-label {
    color: ${({ theme }) => theme.text}cc;
    font-size: 0.9rem;
  }
`;

const ControlsRow = styled.div`
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 12px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
    gap: 0;
  }
`;

const WeekNotice = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: ${({ theme }) => theme.text}bb;
  background: ${({ theme }) => theme.newsBlue}12;
  border: 1px solid ${({ theme }) => theme.newsBlue}44;
  border-radius: 8px;
  padding: 8px 12px;
  margin: 4px 0 6px;
`;

const InlineLinkButton = styled.button`
  background: none;
  border: none;
  padding: 0;
  color: ${({ theme }) => theme.newsBlue};
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;

  &:hover {
    opacity: 0.85;
  }
`;

const DropZone = styled.div<{ $dragging?: boolean }>`
  border-radius: 8px;
  transition:
    background-color 0.15s ease,
    outline 0.15s ease;
  ${({ $dragging, theme }) =>
    $dragging
      ? `
    background-color: ${theme.newsBlue}14;
    outline: 2px dashed ${theme.newsBlue};
    outline-offset: 4px;
  `
      : ""}
`;

const AttachRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin: 6px 0 8px;
`;

const AttachLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;

const AttachHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.text}88;
`;

const AttachedPill = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.newsBlue};
  background: ${({ theme }) => theme.newsBlue}18;
  border: 1px solid ${({ theme }) => theme.newsBlue}55;
  border-radius: 999px;
  padding: 3px 10px;
`;

const AuthorRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
`;

const PostingAs = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.text}88;
`;

const PreviewBox = styled.div`
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: ${({ theme }) => theme.background};
  border: 1px solid ${({ theme }) => theme.neutral3}44;
`;

const PreviewHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
`;

const PreviewLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.7px;
  color: ${({ theme }) => theme.text}88;
`;

const PreviewBadge = styled.span<{ $warn?: boolean }>`
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: ${({ $warn, theme }) => ($warn ? "#f59e0b22" : `${theme.newsBlue}18`)};
  color: ${({ $warn, theme }) => ($warn ? "#d97706" : theme.newsBlue)};
  border: 1px solid ${({ $warn, theme }) => ($warn ? "#f59e0b55" : `${theme.newsBlue}44`)};
`;

const PreviewTitle = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: ${({ theme }) => theme.text};
  margin-bottom: 4px;
`;

const PreviewAuthor = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.text}99;
  margin-top: 8px;
`;

const InlineWarn = styled.div`
  font-size: 12px;
  color: #d97706;
  margin-bottom: 8px;
  line-height: 1.4;
`;

const InlineError = styled.p`
  margin: 6px 0 0;
  font-size: 12.5px;
  color: #ff4444;
`;

const SubmitButton = styled.button`
  border: 1px solid ${({ theme }) => theme.newsBlue};
  border-radius: 8px;
  background: ${({ theme }) => theme.newsBlue};
  height: 3rem;
  width: 100%;
  color: #ffffff;
  margin-top: 1rem;
  font-size: 15px;
  font-weight: bold;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 0.92;
  }

  &:disabled {
    background: ${({ theme }) => theme.text}33;
    border-color: ${({ theme }) => theme.text}33;
    color: ${({ theme }) => theme.text}88;
    cursor: not-allowed;
    opacity: 1;
  }
`;

const StatusBox = styled.div<{ $error?: boolean }>`
  margin-top: 12px;
  font-size: 0.9rem;
  color: ${({ $error, theme }) => ($error ? "#ff4444" : theme.newsBlue)};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
`;

const PriorSection = styled.div`
  margin-top: 24px;
  border-top: 1px solid ${({ theme }) => theme.text}33;
  padding-top: 16px;

  h3 {
    font-size: 15px;
    color: ${({ theme }) => theme.text};
    margin: 0 0 8px;
  }
`;

const PriorCard = styled.div`
  padding: 12px 0;
  border-bottom: 1px solid ${({ theme }) => theme.text}22;

  &:last-child {
    border-bottom: none;
  }
`;

const PriorTitle = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: ${({ theme }) => theme.text};
  margin-bottom: 4px;
`;

const PriorMeta = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.text}88;
  margin-top: 6px;
`;

const PriorActions = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 8px;
`;

const SmallButton = styled.button`
  border: 1px solid ${({ theme }) => theme.newsBlue}66;
  border-radius: 6px;
  background: none;
  color: ${({ theme }) => theme.newsBlue};
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.newsBlue};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &.danger {
    border-color: #ff444466;
    color: #ff4444;

    &:hover {
      border-color: #ff4444;
    }
  }
`;

const EditRow = styled.div`
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

function getPreviewBadgeLabel(blocks: SubmissionBlock[]): string {
  const hasText = blocks.some((b) => b.kind === "text");
  const kinds = new Set(blocks.map((b) => b.kind));
  let mediaLabel: string | null = null;
  if (kinds.has("image")) mediaLabel = "Image";
  else if (kinds.has("video")) mediaLabel = "Video";
  else if (kinds.has("tweet")) mediaLabel = "Tweet";
  else if (kinds.has("instagram")) mediaLabel = "Instagram";
  else if (kinds.has("tiktok")) mediaLabel = "TikTok";
  else if (kinds.has("link")) return "Plain link (won't embed)";

  if (!mediaLabel) return "Text";
  return hasText ? `Text + ${mediaLabel}` : mediaLabel;
}

function getFirstImageFromDataTransfer(files: FileList | null | undefined): File | null {
  if (!files) return null;
  for (let i = 0; i < files.length; i++) {
    if (files[i].type.startsWith("image/")) return files[i];
  }
  return null;
}

function getImageFromClipboard(items: DataTransferItemList | null | undefined): File | null {
  if (!items) return null;
  for (let i = 0; i < items.length; i++) {
    if (items[i].type.startsWith("image/")) {
      return items[i].getAsFile();
    }
  }
  return null;
}

export default function NewsletterSubmit(): React.ReactElement {
  const { leagueId } = useParams<{ leagueId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const theme = useTheme() as any;
  const { currentUser, profile, signIn } = useAuth();
  const { visibleSources, isLoading: feedSourcesLoading } = useFeedSources();

  const stateNewsletterId = (location.state as { newsletterId?: string } | null)?.newsletterId;
  const preferredNewsletterId = stateNewsletterId ?? searchParams.get("newsletter") ?? null;

  const [chosenNewsletterId, setChosenNewsletterId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [week, setWeek] = useState<number>(1);
  const [weekTouched, setWeekTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{
    message: string;
    error: boolean;
    issuePath?: string;
    issueLabel?: string;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);

  /*
   * Resolve submittable newsletters from the user's feed sources plus any
   * explicit route/selection candidates so direct links and logged-out visits
   * still resolve cleanly.
   */
  const selectedNid = getSelectedNewsletterId();
  const selectedQuery = useNewsletterDoc(selectedNid ?? undefined);
  const preferredAlreadyInSources =
    !!preferredNewsletterId &&
    visibleSources.some((s) => s.kind === "newsletter" && s.newsletterId === preferredNewsletterId);
  const preferredQuery = useNewsletterDoc(
    preferredNewsletterId && !preferredAlreadyInSources ? preferredNewsletterId : undefined
  );
  const selectedCoversLeague =
    !!selectedQuery.data && !!leagueId && selectedQuery.data.leagueIds.includes(leagueId);

  const fallbackQuery = useQuery({
    queryKey: ["newslettersForLeague", leagueId],
    queryFn: () => getNewslettersForLeague(leagueId!),
    enabled: !!leagueId && (!selectedNid || (selectedQuery.isFetched && !selectedCoversLeague)),
  });

  const extraCandidates = useMemo(() => {
    const list: ({ id: string } & NewsletterDoc)[] = [];
    if (preferredNewsletterId && preferredQuery.data) {
      list.push({ id: preferredNewsletterId, ...preferredQuery.data });
    }
    if (selectedCoversLeague && selectedNid && selectedQuery.data) {
      list.push({ id: selectedNid, ...selectedQuery.data });
    }
    if (fallbackQuery.data) {
      list.push(...fallbackQuery.data);
    }
    return list;
  }, [
    preferredNewsletterId,
    preferredQuery.data,
    selectedCoversLeague,
    selectedNid,
    selectedQuery.data,
    fallbackQuery.data,
  ]);

  const submittableNewsletters = useMemo(
    () => buildSubmittableNewsletters(visibleSources, extraCandidates),
    [visibleSources, extraCandidates]
  );

  const initialNewsletterId = useMemo(
    () =>
      resolveInitialSubmitNewsletterId({
        submittable: submittableNewsletters,
        preferredNewsletterId,
        routeLeagueId: leagueId,
        selectedNewsletterId: selectedNid,
      }),
    [submittableNewsletters, preferredNewsletterId, leagueId, selectedNid]
  );

  const activeNewsletterId =
    chosenNewsletterId && submittableNewsletters.some((n) => n.id === chosenNewsletterId)
      ? chosenNewsletterId
      : initialNewsletterId;

  const newsletter: SubmittableNewsletter | null = useMemo(
    () => submittableNewsletters.find((n) => n.id === activeNewsletterId) ?? null,
    [submittableNewsletters, activeNewsletterId]
  );

  const effectiveLeagueId = useMemo(() => {
    if (!newsletter) return undefined;
    return leagueId && newsletter.leagueIds.includes(leagueId)
      ? leagueId
      : newsletter.activeLeagueId;
  }, [newsletter, leagueId]);

  const optedOutLeagueNewsletter = useMemo(() => {
    if (!leagueId || newsletter) return null;
    const fromSources = visibleSources.find(
      (s) => s.kind === "newsletter" && s.leagueIds.includes(leagueId)
    );
    if (fromSources) return { name: fromSources.name };
    const fromExtras = extraCandidates.find((c) => c.leagueIds.includes(leagueId));
    if (fromExtras) return { name: fromExtras.name };
    return null;
  }, [leagueId, newsletter, visibleSources, extraCandidates]);

  // Season for the active league within the selected newsletter.
  const season = useMemo(() => {
    if (!newsletter || !effectiveLeagueId) return undefined;
    return (
      newsletter.seasons.find((s) => s.leagueId === effectiveLeagueId)?.season ??
      newsletter.seasons.find((s) => s.leagueId === newsletter.activeLeagueId)?.season
    );
  }, [newsletter, effectiveLeagueId]);

  const stateQuery = useQuery({
    queryKey: ["nflState", effectiveLeagueId],
    queryFn: () => getNflState(effectiveLeagueId),
    enabled: !!effectiveLeagueId,
  });

  const issuesQuery = useQuery({
    queryKey: ["issuesForLeague", newsletter?.id, effectiveLeagueId],
    queryFn: () => getIssuesForLeague(newsletter!.id, effectiveLeagueId!),
    enabled: !!newsletter && !!effectiveLeagueId,
  });

  const publishedWeeks = useMemo(
    () =>
      new Set(
        (issuesQuery.data ?? [])
          .filter((i) => isIssueLive(i) && i.week !== null && i.season === season)
          .map((i) => i.week as number)
      ),
    [issuesQuery.data, season]
  );

  /*
   * Determine the next upcoming issue week: the earliest unpublished week
   * within 1 of the current NFL week, or the current week if unpublished.
   */
  const nextIssueWeek = useMemo(() => {
    if (!stateQuery.data?.week) return null;
    const current = Math.min(stateQuery.data.week, MAX_WEEK);
    let earliestMissing = MAX_WEEK;
    for (let w = 1; w <= MAX_WEEK; w++) {
      if (!publishedWeeks.has(w)) {
        earliestMissing = w;
        break;
      }
    }
    if (Math.abs(earliestMissing - current) <= 1) return earliestMissing;
    return publishedWeeks.has(current) ? null : current;
  }, [stateQuery.data, publishedWeeks]);

  useEffect(() => {
    if (weekTouched || !stateQuery.data?.week) return;
    const current = Math.min(stateQuery.data.week, MAX_WEEK);
    setWeek(nextIssueWeek ?? current);
  }, [weekTouched, stateQuery.data, nextIssueWeek]);

  const weekOptions = useMemo(() => Array.from({ length: MAX_WEEK }, (_, i) => i + 1), []);

  // Fetch this issue's submissions so users can review, edit, or delete theirs.
  const issueIdForQuery = newsletter && season !== undefined ? issueDocId(season, week) : null;
  const { data: mySubmissions, refetch: refetchSubmissions } = useQuery({
    queryKey: ["submissions", newsletter?.id, issueIdForQuery],
    queryFn: () => getSubmissions(newsletter!.id, issueIdForQuery!),
    enabled: !!newsletter && !!issueIdForQuery,
  });
  const mine = useMemo(
    () => (mySubmissions ?? []).filter((s) => s.authorUid === currentUser?.uid),
    [mySubmissions, currentUser?.uid]
  );

  // Inline edit state for prior submissions.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editText, setEditText] = useState("");
  const [editAttachedImage, setEditAttachedImage] = useState<string | null>(null);
  const [editImageLoading, setEditImageLoading] = useState(false);
  const [editImageError, setEditImageError] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [priorError, setPriorError] = useState<string | null>(null);

  const startEdit = (s: { id: string; title: string; text: string }) => {
    const split = splitSubmissionForEdit(s.text);
    setEditingId(s.id);
    setEditTitle(s.title);
    setEditText(split.text);
    setEditAttachedImage(split.attachedImageDataUrl);
    setEditImageError(null);
    setPriorError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
    setEditText("");
    setEditAttachedImage(null);
    setEditImageError(null);
  };

  const selectMenuProps = useMemo(
    () => ({
      PaperProps: {
        sx: {
          backgroundColor: theme.componentBackground,
          color: theme.text,
          border: `1px solid ${theme.neutral3}44`,
          "& .MuiMenuItem-root": {
            color: theme.text,
            "&:hover": {
              backgroundColor: `${theme.newsBlue}22`,
            },
            "&.Mui-selected": {
              backgroundColor: `${theme.newsBlue}33`,
              "&:hover": {
                backgroundColor: `${theme.newsBlue}44`,
              },
            },
          },
        },
      },
    }),
    [theme.componentBackground, theme.text, theme.neutral3, theme.newsBlue]
  );

  const effectiveAuthorName = anonymous
    ? "Anonymous"
    : profile?.customDisplayName || currentUser?.displayName || "Anonymous";

  const draftCombined = useMemo(
    () => composeSubmissionText(text, attachedImage),
    [text, attachedImage]
  );
  const draftBlocks = useMemo(() => parseSubmissionBlocks(draftCombined), [draftCombined]);
  const unembeddableLinks = useMemo(
    () => findUnembeddableBareLinks(draftCombined),
    [draftCombined]
  );

  const handleAttachImageFile = async (file: File) => {
    setImageLoading(true);
    setImageError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setAttachedImage(dataUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Couldn't attach that image.");
    } finally {
      setImageLoading(false);
    }
  };

  const handleAttachEditImageFile = async (file: File) => {
    setEditImageLoading(true);
    setEditImageError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setEditAttachedImage(dataUrl);
    } catch (err) {
      setEditImageError(err instanceof Error ? err.message : "Couldn't attach that image.");
    } finally {
      setEditImageLoading(false);
    }
  };

  const requestPlainTextLinkConfirm = (raw: string, onProceed: () => void): boolean => {
    if (findUnembeddableBareLinks(raw).length === 0) return true;
    setConfirmDialog({
      message:
        "This link won't embed — it'll show as a plain link in the newsletter. If you meant to share an image or video, attach an image directly or use a direct file URL ending in .png, .jpg, .gif, or .mp4.\n\nSubmit anyway?",
      onConfirm: () => {
        setConfirmDialog(null);
        onProceed();
      },
    });
    return false;
  };

  /*
   * Normalize direct media URLs (e.g. schemeless i.imgur.com/... or .gifv) and
   * resolve TikTok short links (/t/{code}, vm., vt.) line-by-line while keeping
   * caption prose and embedded image data URLs untouched.
   */
  const resolveSubmissionText = async (raw: string): Promise<string | null> => {
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const out: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || isImageDataUrl(trimmed)) {
        out.push(trimmed);
        continue;
      }
      const directMediaUrl = getImageUrl(trimmed) ?? getVideoUrl(trimmed);
      if (directMediaUrl) {
        out.push(directMediaUrl);
        continue;
      }
      if (isTikTokUrl(trimmed)) {
        setStatus({ message: "Resolving TikTok link…", error: false });
        const resolved = await resolveTikTokUrl(trimmed);
        if (!resolved) {
          setStatus({
            message:
              "Couldn't resolve that TikTok link — open it in a browser, then paste the full tiktok.com/@…/video/… URL it lands on.",
            error: true,
          });
          return null;
        }
        out.push(resolved.url);
        continue;
      }
      out.push(line);
    }

    return out.join("\n").trim();
  };

  const handleSaveEdit = async (submissionId: string, skipLinkConfirm = false) => {
    const combined = composeSubmissionText(editText, editAttachedImage);
    if (!newsletter || !issueIdForQuery || !combined) return;
    if (
      !skipLinkConfirm &&
      !requestPlainTextLinkConfirm(combined, () => {
        void handleSaveEdit(submissionId, true);
      })
    ) {
      return;
    }
    setEditLoading(true);
    setPriorError(null);
    const resolvedText = await resolveSubmissionText(combined);
    if (resolvedText === null) {
      setEditLoading(false);
      return;
    }
    try {
      await updateSubmission(newsletter.id, issueIdForQuery, submissionId, {
        title: editTitle.trim(),
        text: resolvedText,
      });
      cancelEdit();
      refetchSubmissions();
    } catch (err) {
      console.error("Failed to update submission:", err);
      setPriorError("Couldn't save your changes. Please try again.");
    } finally {
      setEditLoading(false);
    }
  };

  const performDelete = async (submissionId: string) => {
    if (!newsletter || !issueIdForQuery) return;
    setPriorError(null);
    try {
      await deleteSubmission(newsletter.id, issueIdForQuery, submissionId);
      refetchSubmissions();
    } catch (err) {
      console.error("Failed to delete submission:", err);
      setPriorError("Couldn't delete that submission. Please try again.");
    }
  };

  const handleDelete = (submissionId: string) => {
    if (!newsletter || !issueIdForQuery) return;
    setConfirmDialog({
      message: "Delete this submission? This can't be undone.",
      onConfirm: () => {
        setConfirmDialog(null);
        void performDelete(submissionId);
      },
    });
  };

  const canSubmit =
    !!currentUser &&
    !!newsletter &&
    !!effectiveLeagueId &&
    season !== undefined &&
    draftCombined !== "" &&
    !loading &&
    !imageLoading;

  const handleSignIn = async () => {
    try {
      await signIn();
    } catch (err) {
      console.error("Sign in failed:", err);
    }
  };

  const handleSubmit = async (skipLinkConfirm = false) => {
    if (
      !canSubmit ||
      !newsletter ||
      season === undefined ||
      !currentUser ||
      !effectiveLeagueId ||
      !draftCombined
    ) {
      return;
    }
    if (
      !skipLinkConfirm &&
      !requestPlainTextLinkConfirm(draftCombined, () => {
        void handleSubmit(true);
      })
    ) {
      return;
    }
    setLoading(true);
    setStatus(null);
    const resolvedText = await resolveSubmissionText(draftCombined);
    if (resolvedText === null) {
      setLoading(false);
      return;
    }

    const targetIssueId = issueDocId(season, week);
    try {
      await addSubmission(newsletter.id, targetIssueId, {
        title: title.trim(),
        text: resolvedText,
        authorUid: currentUser.uid,
        authorName: effectiveAuthorName,
        season,
        week,
        leagueId: effectiveLeagueId,
      });
      const weekIsLive = publishedWeeks.has(week);
      setStatus({
        message: weekIsLive
          ? `Submitted! It's live at the bottom of Week ${week}.`
          : `Submitted! It'll appear at the bottom of Week ${week} once it's published.`,
        error: false,
        issuePath: weekIsLive ? `/n/${newsletter.id}/issue/${targetIssueId}` : undefined,
        issueLabel: weekIsLive ? `View in Week ${week} →` : undefined,
      });
      setTitle("");
      setText("");
      setAttachedImage(null);
      setImageError(null);
      refetchSubmissions();
    } catch (err) {
      console.error("Failed to submit:", err);
      setStatus({ message: "Something went wrong. Please try again.", error: true });
    } finally {
      setLoading(false);
    }
  };

  const isLoadingNewsletters =
    (!!currentUser && feedSourcesLoading) ||
    (!!preferredNewsletterId && !preferredAlreadyInSources && preferredQuery.isLoading) ||
    (!!leagueId && (selectedQuery.isLoading || fallbackQuery.isLoading));

  if (isLoadingNewsletters && !newsletter) return <Centered>Loading…</Centered>;
  if (!currentUser && !leagueId) {
    return (
      <IssuePage>
        <FormCard>
          <h2>Submit to a newsletter</h2>
          <p className="subtitle">Sign in with Google to submit to your leagues' newsletters.</p>
          <SubmitButton type="button" onClick={handleSignIn}>
            Sign in with Google
          </SubmitButton>
        </FormCard>
      </IssuePage>
    );
  }
  if (leagueId && !newsletter) {
    if (optedOutLeagueNewsletter) {
      return (
        <Centered>
          <div>
            <p>Member submissions aren't enabled for {optedOutLeagueNewsletter.name}.</p>
            {submittableNewsletters.length > 0 && (
              <SmallButton type="button" onClick={() => navigate("/newsletter-submit")}>
                Submit to another newsletter
              </SmallButton>
            )}
          </div>
        </Centered>
      );
    }
    return (
      <Centered>
        No newsletter found for this league yet. A newsletter needs to exist before you can submit.
      </Centered>
    );
  }
  if (!newsletter) {
    return (
      <Centered>
        None of your newsletters have member submissions enabled yet. Editors can turn on Member
        submissions in Newsletter Settings.
      </Centered>
    );
  }
  if (season === undefined) {
    return <Centered>This league isn't part of the newsletter's seasons.</Centered>;
  }

  const weekControl = (
    <FormControl fullWidth margin="normal">
      <InputLabel id="submit-week-label">Week</InputLabel>
      <Select<number>
        labelId="submit-week-label"
        label="Week"
        value={week}
        MenuProps={selectMenuProps}
        onChange={(e) => {
          setWeek(Number(e.target.value));
          setWeekTouched(true);
          setStatus(null);
        }}
      >
        {weekOptions.map((w) => (
          <MenuItem key={w} value={w}>
            Week {w}
            {publishedWeeks.has(w) ? " (published)" : w === nextIssueWeek ? " (next issue)" : ""}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  return (
    <IssuePage>
      <FormCard>
        <h2>Submit to {newsletter.name}</h2>
        <p className="subtitle">
          Your submission will appear at the bottom of that week's newsletter.
        </p>

        {submittableNewsletters.length > 1 ? (
          <ControlsRow>
            <FormControl fullWidth margin="normal">
              <InputLabel id="submit-newsletter-label">Newsletter</InputLabel>
              <Select<string>
                labelId="submit-newsletter-label"
                label="Newsletter"
                value={newsletter.id}
                MenuProps={selectMenuProps}
                onChange={(e) => {
                  setChosenNewsletterId(e.target.value);
                  setWeekTouched(false);
                  setStatus(null);
                  cancelEdit();
                }}
              >
                {submittableNewsletters.map((nl) => (
                  <MenuItem key={nl.id} value={nl.id}>
                    {nl.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {weekControl}
          </ControlsRow>
        ) : (
          weekControl
        )}

        {publishedWeeks.has(week) && (
          <WeekNotice>
            <span>
              Week {week} is already published — your submission will still appear at the bottom of
              it.
            </span>
            {nextIssueWeek && nextIssueWeek !== week && (
              <InlineLinkButton
                type="button"
                onClick={() => {
                  setWeek(nextIssueWeek);
                  setWeekTouched(true);
                  setStatus(null);
                }}
              >
                Switch to Week {nextIssueWeek}
              </InlineLinkButton>
            )}
          </WeekNotice>
        )}

        <TextField
          fullWidth
          margin="normal"
          label="Title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Brief headline"
        />

        <DropZone
          $dragging={isDragging}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = getFirstImageFromDataTransfer(e.dataTransfer.files);
            if (file) {
              void handleAttachImageFile(file);
            }
          }}
        >
          <TextField
            fullWidth
            margin="normal"
            label="Meme, quote, or link"
            multiline
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const file = getImageFromClipboard(e.clipboardData?.items);
              if (file) {
                e.preventDefault();
                void handleAttachImageFile(file);
              }
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Write a quote/caption, paste a screenshot, or drop in a tweet, Instagram, TikTok, or direct media URL"
            helperText="Paste a screenshot, attach an image below, or drop in a tweet, Instagram, TikTok, or direct media URL."
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleAttachImageFile(file);
            }}
          />

          <AttachRow>
            <AttachLeft>
              <SmallButton
                type="button"
                disabled={imageLoading || loading}
                onClick={() => fileInputRef.current?.click()}
              >
                {imageLoading
                  ? "Processing…"
                  : attachedImage
                    ? "Replace image"
                    : "Attach image / meme"}
              </SmallButton>
              {!attachedImage && <AttachHint>or paste / drag an image</AttachHint>}
            </AttachLeft>
            {attachedImage && (
              <AttachedPill>
                <span>Image attached</span>
                <InlineLinkButton
                  type="button"
                  onClick={() => {
                    setAttachedImage(null);
                    setImageError(null);
                  }}
                >
                  Remove
                </InlineLinkButton>
              </AttachedPill>
            )}
          </AttachRow>
          {imageError && <InlineError>{imageError}</InlineError>}
        </DropZone>

        <AuthorRow>
          <FormControlLabel
            control={
              <Checkbox checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            }
            label="Post anonymously"
          />
          <PostingAs>Posting as {effectiveAuthorName}</PostingAs>
        </AuthorRow>

        {draftCombined && (
          <PreviewBox>
            <PreviewHeader>
              <PreviewLabel>Live preview</PreviewLabel>
              <PreviewBadge $warn={unembeddableLinks.length > 0}>
                {getPreviewBadgeLabel(draftBlocks)}
              </PreviewBadge>
            </PreviewHeader>
            {unembeddableLinks.length > 0 && (
              <InlineWarn>
                That link won't embed — attach an image above or paste a direct .png/.jpg/.gif/.mp4
                link.
              </InlineWarn>
            )}
            {title.trim() && <PreviewTitle>{title.trim()}</PreviewTitle>}
            <SubmissionContent text={draftCombined} title={title.trim()} compact />
            <PreviewAuthor>— {effectiveAuthorName}</PreviewAuthor>
          </PreviewBox>
        )}

        {currentUser ? (
          <SubmitButton type="button" onClick={() => void handleSubmit()} disabled={!canSubmit}>
            {loading ? "Submitting…" : "Submit"}
          </SubmitButton>
        ) : (
          <SubmitButton type="button" onClick={handleSignIn}>
            Sign in with Google to submit
          </SubmitButton>
        )}

        {status && (
          <StatusBox $error={status.error}>
            <span>{status.message}</span>
            {status.issuePath && status.issueLabel && (
              <InlineLinkButton type="button" onClick={() => navigate(status.issuePath!)}>
                {status.issueLabel}
              </InlineLinkButton>
            )}
          </StatusBox>
        )}

        {mine.length > 0 && (
          <PriorSection>
            <h3>Your submissions for Week {week}</h3>
            {priorError && <InlineError style={{ marginBottom: 8 }}>{priorError}</InlineError>}
            {mine.map((s) => (
              <PriorCard key={s.id}>
                {editingId === s.id ? (
                  <EditRow>
                    <TextField
                      fullWidth
                      size="small"
                      label="Title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                    <TextField
                      fullWidth
                      size="small"
                      label="Text"
                      multiline
                      rows={3}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onPaste={(e) => {
                        const file = getImageFromClipboard(e.clipboardData?.items);
                        if (file) {
                          e.preventDefault();
                          void handleAttachEditImageFile(file);
                        }
                      }}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          e.preventDefault();
                          void handleSaveEdit(s.id);
                        }
                      }}
                    />
                    <input
                      ref={editFileInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void handleAttachEditImageFile(file);
                      }}
                    />
                    <AttachRow style={{ margin: "2px 0" }}>
                      <SmallButton
                        type="button"
                        disabled={editImageLoading || editLoading}
                        onClick={() => editFileInputRef.current?.click()}
                      >
                        {editImageLoading
                          ? "Processing…"
                          : editAttachedImage
                            ? "Replace image"
                            : "Attach image"}
                      </SmallButton>
                      {editAttachedImage && (
                        <AttachedPill>
                          <span>Image attached</span>
                          <InlineLinkButton
                            type="button"
                            onClick={() => {
                              setEditAttachedImage(null);
                              setEditImageError(null);
                            }}
                          >
                            Remove
                          </InlineLinkButton>
                        </AttachedPill>
                      )}
                    </AttachRow>
                    {editImageError && <InlineError>{editImageError}</InlineError>}
                    <PriorActions>
                      <SmallButton
                        type="button"
                        onClick={() => void handleSaveEdit(s.id)}
                        disabled={
                          editLoading ||
                          editImageLoading ||
                          (editText.trim() === "" && !editAttachedImage)
                        }
                      >
                        {editLoading ? "Saving…" : "Save"}
                      </SmallButton>
                      <SmallButton type="button" onClick={cancelEdit} disabled={editLoading}>
                        Cancel
                      </SmallButton>
                    </PriorActions>
                  </EditRow>
                ) : (
                  <>
                    <PriorTitle>{s.title || "(untitled)"}</PriorTitle>
                    <SubmissionContent text={s.text} title={s.title} compact />
                    <PriorMeta>
                      {s.authorName === "Anonymous"
                        ? "Posted anonymously"
                        : `Posted as ${s.authorName}`}
                    </PriorMeta>
                    <PriorActions>
                      <SmallButton type="button" onClick={() => startEdit(s)}>
                        Edit
                      </SmallButton>
                      <SmallButton
                        type="button"
                        className="danger"
                        onClick={() => handleDelete(s.id)}
                      >
                        Delete
                      </SmallButton>
                    </PriorActions>
                  </>
                )}
              </PriorCard>
            ))}
          </PriorSection>
        )}
      </FormCard>

      <CustomConfirm
        isOpen={!!confirmDialog}
        message={confirmDialog?.message ?? ""}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
    </IssuePage>
  );
}

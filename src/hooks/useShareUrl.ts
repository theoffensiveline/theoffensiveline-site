import { useQuery } from "@tanstack/react-query";
import { getShareUrl } from "../utils/api/proxyService";

/**
 * Pre-resolve the OG-enabled share URL for a newsletter or issue so ShareButton
 * can invoke navigator.share() synchronously inside the tap gesture (required
 * by iOS Safari). Returns undefined while loading or when unconfigured.
 */
export function useShareUrl(newsletterId?: string, issueId?: string): string | undefined {
  const { data } = useQuery({
    queryKey: ["shareUrl", newsletterId ?? "", issueId ?? ""],
    queryFn: () => getShareUrl(newsletterId!, issueId),
    enabled: Boolean(newsletterId),
    staleTime: Infinity,
  });
  return data ?? undefined;
}

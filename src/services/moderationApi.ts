import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Flagging, the admin review queue, post deletion and user suspension.
 *
 * `canModerate` comes from the server. The app hides the admin surfaces
 * when it's false, but every one of these endpoints re-checks the same
 * two-account list, so hiding the UI is convenience rather than the
 * security boundary.
 */

export const FLAG_REASONS = [
  "spam",
  "harassment",
  "hate_speech",
  "misinformation",
  "nudity",
  "violence",
  "scam",
  "other",
] as const;

export type FlagReason = (typeof FLAG_REASONS)[number];

export const FLAG_REASON_LABELS: Record<FlagReason, string> = {
  spam: "Spam or scam",
  harassment: "Harassment or bullying",
  hate_speech: "Hate speech",
  misinformation: "False information",
  nudity: "Nudity or sexual content",
  violence: "Violence or threats",
  scam: "Fraud",
  other: "Something else",
};

export interface FlaggedPost {
  _id: string;
  type: string;
  title: string;
  body: string;
  images: { url: string }[];
  createdAt: string;
  visibility: string;
  flagCount: number;
  moderation: { state: string; reviewedBy?: string | null; note?: string | null };
  author: {
    _id: string;
    name: string;
    email: string;
    profilePicture: string | null;
    avatarConfig: any;
    status: string;
  } | null;
  flags: { reason: FlagReason; notes: string; createdAt: string; reporter: string }[];
}

export interface ModeratedUser {
  _id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  avatarConfig: any;
  status: "active" | "suspended";
  suspension: {
    reason: string | null;
    suspendedAt: string | null;
    suspendedUntil: string | null;
    suspendedBy: string | null;
  } | null;
}

export async function canModerate(): Promise<boolean> {
  try {
    const res = await axiosInstance.get("/moderation/permissions");
    return Boolean(res.data?.canModerate);
  } catch {
    return false;
  }
}

export async function flagPost(
  contentId: string,
  reason: FlagReason,
  notes = ""
) {
  const res = await axiosInstance.post(`/moderation/flag/${contentId}`, {
    reason,
    notes,
  });
  return res.data as {
    success: boolean;
    alreadyFlagged: boolean;
    flagCount: number;
    message: string;
  };
}

export async function unflagPost(contentId: string) {
  const res = await axiosInstance.delete(`/moderation/flag/${contentId}`);
  return res.data;
}

export async function fetchFlagged(page = 1, state = "pending") {
  const res = await axiosInstance.get(
    `/moderation/flagged?page=${page}&state=${state}`
  );
  return res.data as {
    items: FlaggedPost[];
    page: number;
    total: number;
    hasMore: boolean;
  };
}

/** Deletes any post — flagged or not, whoever wrote it. */
export async function adminDeletePost(contentId: string) {
  const res = await axiosInstance.delete(`/moderation/post/${contentId}`);
  return res.data;
}

export async function reviewPost(
  contentId: string,
  state: "reviewed" | "dismissed" | "pending",
  note = ""
) {
  const res = await axiosInstance.patch(`/moderation/post/${contentId}/review`, {
    state,
    note,
  });
  return res.data;
}

export async function searchUsers(query = "", status?: "active" | "suspended") {
  const params = new URLSearchParams();
  if (query) params.set("query", query);
  if (status) params.set("status", status);
  const qs = params.toString();
  const res = await axiosInstance.get(`/moderation/users${qs ? `?${qs}` : ""}`);
  return (res.data?.users || []) as ModeratedUser[];
}

/** `days` omitted means an indefinite suspension. */
export async function suspendUser(
  userId: string,
  reason = "",
  days?: number | null
) {
  const res = await axiosInstance.post(`/moderation/users/${userId}/suspend`, {
    reason,
    days: days ?? null,
  });
  return res.data;
}

export async function unsuspendUser(userId: string) {
  const res = await axiosInstance.post(`/moderation/users/${userId}/unsuspend`);
  return res.data;
}

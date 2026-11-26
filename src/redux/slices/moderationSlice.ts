import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

/**
 * Block & snooze for users and families (server: POST /users/moderation,
 * GET /users/moderation/me — see utils/kokohor/moderation.js).
 *
 *  - Block user:   hides their posts, refuses 1-1 messages & calls, no notifications.
 *  - Block family: hidden from your feeds & unread counts, no notifications or call ringing.
 *  - Snooze:       mutes notifications & ringing until a time; content stays visible.
 */

export type ModerationTarget = "user" | "family";
export type ModerationAction = "block" | "unblock" | "snooze" | "unsnooze";

export interface ModerationEntity {
  _id: string;
  firstName?: string;
  lastName?: string;
  profilePicture?: string;
  familyName?: string;
  familyPhoto?: string;
}

export interface Snooze {
  targetType: ModerationTarget;
  target: string;
  until: string;
  name?: string;
}

interface ModerationState {
  blockedUsers: ModerationEntity[];
  blockedFamilies: ModerationEntity[];
  snoozes: Snooze[];
  loaded: boolean;
  saving: boolean;
  error: string | null;
}

const initialState: ModerationState = {
  blockedUsers: [],
  blockedFamilies: [],
  snoozes: [],
  loaded: false,
  saving: false,
  error: null,
};

type Payload = { blockedUsers: ModerationEntity[]; blockedFamilies: ModerationEntity[]; snoozes: Snooze[] };

export const fetchModeration = createAsyncThunk("moderation/fetch", async (_: void, { rejectWithValue }) => {
  try {
    const res = await axiosInstance.get("/users/moderation/me");
    return res.data as Payload;
  } catch (error: any) {
    return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to load");
  }
});

export const updateModeration = createAsyncThunk(
  "moderation/update",
  async (
    args: { action: ModerationAction; targetType: ModerationTarget; targetId: string; hours?: number },
    { rejectWithValue }
  ) => {
    try {
      const res = await axiosInstance.post("/users/moderation", args);
      return res.data as Payload;
    } catch (error: any) {
      return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to update");
    }
  }
);

const apply = (state: ModerationState, p: Payload) => {
  state.blockedUsers = (p.blockedUsers || []).filter(Boolean);
  state.blockedFamilies = (p.blockedFamilies || []).filter(Boolean);
  state.snoozes = p.snoozes || [];
  state.loaded = true;
};

const moderationSlice = createSlice({
  name: "moderation",
  initialState,
  reducers: {
    resetModeration: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchModeration.fulfilled, (state, action) => apply(state, action.payload))
      .addCase(updateModeration.pending, (state) => {
        state.saving = true;
        state.error = null;
      })
      .addCase(updateModeration.fulfilled, (state, action) => {
        state.saving = false;
        apply(state, action.payload);
      })
      .addCase(updateModeration.rejected, (state, action) => {
        state.saving = false;
        state.error = action.payload as string;
      });
  },
});

// ---- helpers (pass state.moderation) ----
const idOf = (e: ModerationEntity | string) => (typeof e === "string" ? e : e?._id);
export const isUserBlocked = (m: ModerationState, userId?: string) =>
  !!userId && m.blockedUsers.some((u) => idOf(u) === userId);
export const isFamilyBlocked = (m: ModerationState, familyId?: string) =>
  !!familyId && m.blockedFamilies.some((f) => idOf(f) === familyId);
export const activeSnooze = (m: ModerationState, targetType: ModerationTarget, id?: string) =>
  id
    ? m.snoozes.find((s) => s.targetType === targetType && s.target === id && new Date(s.until).getTime() > Date.now())
    : undefined;

export const SNOOZE_OPTIONS = [
  { label: "1 hour", hours: 1 },
  { label: "8 hours", hours: 8 },
  { label: "24 hours", hours: 24 },
  { label: "1 week", hours: 24 * 7 },
];

export const { resetModeration } = moderationSlice.actions;
export default moderationSlice.reducer;

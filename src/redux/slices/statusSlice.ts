import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

export type StatusMediaType = "image" | "video" | "text";
export type StatusAudienceMode = "everyone" | "families" | "people" | "exclude";

export interface StatusAuthor {
  _id: string;
  firstName?: string;
  lastName?: string;
  profilePicture?: string;
  verificationStatus?: "unverified" | "pending" | "verified" | "rejected";
  verificationBadgeVisible?: boolean;
}

export interface StatusAudience {
  mode: StatusAudienceMode;
  allFamilies?: boolean;
  familyIds?: string[];
  userIds?: string[];
  excludeFamilyIds?: string[];
  excludeUserIds?: string[];
}

export interface StatusViewer {
  userId: StatusAuthor | string;
  viewedAt: string;
  hidden?: boolean;
}

export interface StatusItem {
  _id: string;
  author: StatusAuthor | string;
  mediaType: StatusMediaType;
  mediaUrl?: string;
  caption?: string;
  backgroundColor?: string;
  textColor?: string;
  audience: StatusAudience;
  viewers: StatusViewer[];
  createdAt: string;
  expiresAt: string;
}

export interface StatusGroup {
  author: StatusAuthor | string;
  statuses: StatusItem[];
}

interface StatusState {
  groups: StatusGroup[];
  loading: boolean;
  posting: boolean;
  error?: string | null;
  // Viewer list for whichever status the "Viewed by" screen is currently open on.
  viewersByStatusId: Record<string, { viewers: StatusViewer[]; totalViews: number }>;
  // Whether *I* have hidden my own view, per status (so the viewer screen
  // can reflect my choice immediately without waiting on a refetch).
  myHiddenViewByStatusId: Record<string, boolean>;
}

const initialState: StatusState = {
  groups: [],
  loading: false,
  posting: false,
  error: null,
  viewersByStatusId: {},
  myHiddenViewByStatusId: {},
};

export const fetchStatuses = createAsyncThunk(
  "status/fetchAll",
  async (_: void, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/status");
      return res.data.groups as StatusGroup[];
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to load statuses");
    }
  }
);

export interface CreateStatusArgs {
  mediaType: StatusMediaType;
  media?: { uri: string; name: string; type: string }; // omitted for "text"
  caption?: string;
  backgroundColor?: string;
  textColor?: string;
  audience: StatusAudience;
}

export const createStatus = createAsyncThunk(
  "status/create",
  async (args: CreateStatusArgs, { rejectWithValue }) => {
    try {
      const form = new FormData();
      form.append("mediaType", args.mediaType);
      if (args.caption) form.append("caption", args.caption);
      if (args.backgroundColor) form.append("backgroundColor", args.backgroundColor);
      if (args.textColor) form.append("textColor", args.textColor);
      form.append("audience", JSON.stringify(args.audience));
      if (args.media) {
        form.append("media", {
          uri: args.media.uri,
          name: args.media.name,
          type: args.media.type,
        } as any);
      }
      const res = await axiosInstance.post("/status", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return res.data.status as StatusItem;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to post status");
    }
  }
);

export const markStatusViewed = createAsyncThunk(
  "status/markViewed",
  async (args: string | { id: string; hidden?: boolean }, { rejectWithValue }) => {
    const id = typeof args === "string" ? args : args.id;
    const hidden = typeof args === "string" ? undefined : args.hidden;
    try {
      await axiosInstance.post(`/status/${id}/view`, hidden !== undefined ? { hidden } : {});
      return { id, hidden };
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to mark status viewed");
    }
  }
);

/** Toggle "hide my view" after the fact, from the viewer-list screen. */
export const setMyViewHidden = createAsyncThunk(
  "status/setViewHidden",
  async (args: { id: string; hidden: boolean }, { rejectWithValue }) => {
    try {
      await axiosInstance.post(`/status/${args.id}/view-hidden`, { hidden: args.hidden });
      return args;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to update view visibility");
    }
  }
);

/** Author-only: who's viewed this status (hidden viewers excluded, by the server). */
export const fetchStatusViewers = createAsyncThunk(
  "status/fetchViewers",
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get(`/status/${id}/viewers`);
      return { id, viewers: res.data.viewers as StatusViewer[], totalViews: res.data.totalViews as number };
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to load viewers");
    }
  }
);

/** Forward a status (mine or someone else's) to one or more contacts. */
export const forwardStatus = createAsyncThunk(
  "status/forward",
  async (args: { id: string; toUserIds: string[] }, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.post(`/status/${args.id}/forward`, { toUserIds: args.toUserIds });
      return res.data;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to forward status");
    }
  }
);

export const deleteStatus = createAsyncThunk(
  "status/delete",
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosInstance.delete(`/status/${id}`);
      return id;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to delete status");
    }
  }
);

export const muteStatusTarget = createAsyncThunk(
  "status/mute",
  async (args: { targetType: "user" | "family"; targetId: string }, { rejectWithValue }) => {
    try {
      await axiosInstance.post("/status/mute", args);
      return args;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to mute");
    }
  }
);

export const unmuteStatusTarget = createAsyncThunk(
  "status/unmute",
  async (args: { targetType: "user" | "family"; targetId: string }, { rejectWithValue }) => {
    try {
      await axiosInstance.post("/status/unmute", args);
      return args;
    } catch (error: any) {
      return rejectWithValue(error?.response?.data?.message || "Failed to unmute");
    }
  }
);

const statusSlice = createSlice({
  name: "status",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchStatuses.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchStatuses.fulfilled, (state, action: PayloadAction<StatusGroup[]>) => {
        state.loading = false;
        state.groups = action.payload;
      })
      .addCase(fetchStatuses.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(createStatus.pending, (state) => {
        state.posting = true;
      })
      .addCase(createStatus.fulfilled, (state, action: PayloadAction<StatusItem>) => {
        state.posting = false;
        const authorId =
          typeof action.payload.author === "string" ? action.payload.author : action.payload.author._id;
        const existing = state.groups.find(
          (g) => (typeof g.author === "string" ? g.author : g.author._id) === authorId
        );
        if (existing) {
          existing.statuses.push(action.payload);
        } else {
          state.groups.unshift({ author: action.payload.author, statuses: [action.payload] });
        }
      })
      .addCase(createStatus.rejected, (state) => {
        state.posting = false;
      })
      .addCase(markStatusViewed.fulfilled, (state, action) => {
        // Optimistic-enough: viewer list isn't critical client-side, the
        // important bit (not re-prompting "New") is handled by the screen's
        // own locally-tracked viewed-id set.
        if (action.payload?.hidden !== undefined) {
          state.myHiddenViewByStatusId[action.payload.id] = action.payload.hidden;
        }
      })
      .addCase(setMyViewHidden.fulfilled, (state, action) => {
        state.myHiddenViewByStatusId[action.payload.id] = action.payload.hidden;
      })
      .addCase(fetchStatusViewers.fulfilled, (state, action) => {
        state.viewersByStatusId[action.payload.id] = {
          viewers: action.payload.viewers,
          totalViews: action.payload.totalViews,
        };
      })
      .addCase(deleteStatus.fulfilled, (state, action: PayloadAction<string>) => {
        state.groups = state.groups
          .map((g) => ({ ...g, statuses: g.statuses.filter((s) => s._id !== action.payload) }))
          .filter((g) => g.statuses.length > 0);
      });
  },
});

export default statusSlice.reducer;

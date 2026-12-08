import {
  createSlice,
  createAsyncThunk,
  PayloadAction,
  AnyAction,
} from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";
import { upsertPrivateNoteLocal, PrivateNote, NoteDocument } from "./notesSlice";

// --- Interfaces ---

export interface SafetyNetUserRef {
  _id: string;
  firstName: string;
  lastName: string;
  email?: string;
  profilePicture?: string;
  avatar?: string;
}

export interface SafetyNet {
  _id: string;
  family: string;
  createdBy: SafetyNetUserRef | string;
  title: string;
  description?: string;
  imageUrls: string[];
  audioUrls: string[];
  videoUrls: string[];
  documents?: NoteDocument[];
  assignedUsers: SafetyNetUserRef[];
  triggerDate: string;
  status: "PENDING" | "RELEASED" | "CANCELLED";
  isEditable?: boolean;
  shareToMe?: boolean;
  isLocked?: boolean;
  deletedAt?: string | null;
  purgeAfter?: string | null;
  createdAt: string;
  updatedAt?: string;
}

interface SafetyNetState {
  safetyNets: SafetyNet[];
  assignedNets: SafetyNet[];
  trashedNets: SafetyNet[];
  selectedNet: SafetyNet | null;
  loading: boolean;
  isSubmitting: boolean;
  error: string | null;
}

const initialState: SafetyNetState = {
  safetyNets: [],
  assignedNets: [],
  trashedNets: [],
  selectedNet: null,
  loading: false,
  isSubmitting: false,
  error: null,
};

const getCurrentUserId = (getState: () => any): string => {
  const user = getState()?.user?.user;
  return String(user?._id || user?.id || "");
};

// --- Async Thunks ---

// 1. Create Safety Net (routes to PrivateNote when shareToMe is true)
export const createSafetyNet = createAsyncThunk(
  "safetyNet/create",
  async (
    { familyId, formData }: { familyId: string; formData: FormData },
    { dispatch, getState, rejectWithValue },
  ) => {
    try {
      const response = await axiosInstance.post(
        `/safety-net/${familyId}`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      const createdNet: SafetyNet = response.data.safetyNet;
      const privateNote: PrivateNote | undefined = response.data.privateNote;
      const currentUserId = getCurrentUserId(getState);

      if (privateNote && currentUserId) {
        dispatch(upsertPrivateNoteLocal({ note: privateNote, currentUserId }));
      }

      return createdNet;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error?.data?.message || error.response?.data?.message || error.message || "Failed to create",
      );
    }
  },
);

/** Reloads one family's vaults after a `kokohor:safety-net:changed` event. */
export const applySafetyNetEvent =
  (event: { action?: string; safetyNetId?: string; familyId?: string }) =>
  (dispatch: any, getState: () => any) => {
    if (!event?.safetyNetId) return;
    const state = getState()?.safetyNet as SafetyNetState | undefined;
    if (event.action === "delete") {
      dispatch(safetyNetSlice.actions.removeSafetyNetLocal(event.safetyNetId));
      return;
    }
    // Only refetch a family the user currently has loaded.
    const known = [...(state?.safetyNets || []), ...(state?.assignedNets || []), ...(state?.trashedNets || [])];
    const familyId = event.familyId || "";
    const loaded = known.some((n) => String((n as any).family?._id || n.family) === familyId);
    if (familyId && (loaded || event.action === "released")) {
      dispatch(getFamilySafetyNets(familyId));
      dispatch(getAssignedSafetyNets(familyId));
    }
    if (known.some((n) => n._id === event.safetyNetId && n.deletedAt) || event.action === "upsert") {
      dispatch(getTrashedSafetyNets());
    }
  };

// 2. Get All Family Safety Nets
export const getFamilySafetyNets = createAsyncThunk(
  "safetyNet/getFamily",
  async (familyId: string, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(
        `/safety-net/family/${familyId}`,
      );
      return response.data;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message || error.message || "Failed to fetch",
      );
    }
  },
);

// 3. Get Vaults Assigned to Current User
export const getAssignedSafetyNets = createAsyncThunk(
  "safetyNet/getAssigned",
  async (familyId: string, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(
        `/safety-net/assigned/${familyId}`,
      );
      return response.data;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message ||
          error.message ||
          "Failed to fetch shared vaults",
      );
    }
  },
);

// 3b. Get Trashed Safety Nets (90-day retention)
export const getTrashedSafetyNets = createAsyncThunk(
  "safetyNet/getTrash",
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get("/safety-net/trash/me");
      return response.data;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message ||
          error.message ||
          "Failed to fetch trashed safety nets",
      );
    }
  },
);

// 4. Get Safety Net By ID
export const getSafetyNetById = createAsyncThunk(
  "safetyNet/getById",
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(`/safety-net/${id}`);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message ||
          error.message ||
          "Failed to load vault",
      );
    }
  },
);

// 5. Update Safety Net (full owner edit + syncs private note if shareToMe is true)
export const updateSafetyNet = createAsyncThunk(
  "safetyNet/update",
  async (
    { id, formData }: { id: string; formData: FormData },
    { dispatch, getState, rejectWithValue },
  ) => {
    try {
      const response = await axiosInstance.put(`/safety-net/${id}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const updatedNet: SafetyNet = response.data.safetyNet;
      const privateNote: PrivateNote | undefined = response.data.privateNote;
      const currentUserId = getCurrentUserId(getState);

      if (privateNote && currentUserId) {
        dispatch(upsertPrivateNoteLocal({ note: privateNote, currentUserId }));
      }

      return updatedNet;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message || error.message || "Update failed",
      );
    }
  },
);

// 5b. Restore Safety Net from 90-day Trash
export const restoreSafetyNet = createAsyncThunk(
  "safetyNet/restore",
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.post(`/safety-net/${id}/restore`);
      return response.data.safetyNet as SafetyNet;
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message || error.message || "Restore failed",
      );
    }
  },
);

// 6. Delete Safety Net (soft delete to 90-day Trash by default, or hard delete with permanent: true)
export const deleteSafetyNet = createAsyncThunk(
  "safetyNet/delete",
  async (
    arg: string | { id: string; permanent?: boolean },
    { rejectWithValue },
  ) => {
    const id = typeof arg === "string" ? arg : arg.id;
    const permanent = typeof arg === "string" ? false : Boolean(arg.permanent);

    try {
      await axiosInstance.delete(`/safety-net/${id}`, {
        params: permanent ? { permanent: "true" } : undefined,
      });
      return { id, permanent };
    } catch (error: any) {
      return rejectWithValue(
        error?.data?.message || error.response?.data?.message || error.message || "Delete failed",
      );
    }
  },
);

// --- Slice ---

const safetyNetSlice = createSlice({
  name: "safetyNet",
  initialState,
  reducers: {
    clearSafetyNetError: (state) => {
      state.error = null;
    },
    clearSelectedNet: (state) => {
      state.selectedNet = null;
    },
    upsertSafetyNetLocal: (state, action: PayloadAction<SafetyNet>) => {
      const item = action.payload;
      if (item.deletedAt) {
        state.safetyNets = state.safetyNets.filter((n) => n._id !== item._id);
        state.assignedNets = state.assignedNets.filter(
          (n) => n._id !== item._id,
        );
        const tIdx = state.trashedNets.findIndex((n) => n._id === item._id);
        if (tIdx !== -1) state.trashedNets[tIdx] = item;
        else state.trashedNets.unshift(item);
      } else {
        state.trashedNets = state.trashedNets.filter((n) => n._id !== item._id);
        const idx = state.safetyNets.findIndex((n) => n._id === item._id);
        if (idx !== -1) state.safetyNets[idx] = item;
        else state.safetyNets.unshift(item);
      }
      if (state.selectedNet?._id === item._id) {
        state.selectedNet = item;
      }
    },
    removeSafetyNetLocal: (state, action: PayloadAction<string>) => {
      const id = action.payload;
      state.safetyNets = state.safetyNets.filter((n) => n._id !== id);
      state.assignedNets = state.assignedNets.filter((n) => n._id !== id);
      state.trashedNets = state.trashedNets.filter((n) => n._id !== id);
      if (state.selectedNet?._id === id) state.selectedNet = null;
    },
    resetSafetyNetState: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(getFamilySafetyNets.fulfilled, (state, action) => {
        state.loading = false;
        state.safetyNets = action.payload;
      })
      .addCase(getAssignedSafetyNets.fulfilled, (state, action) => {
        state.loading = false;
        state.assignedNets = action.payload;
      })
      .addCase(getTrashedSafetyNets.fulfilled, (state, action) => {
        state.loading = false;
        state.trashedNets = action.payload;
      })
      .addCase(getSafetyNetById.fulfilled, (state, action) => {
        state.loading = false;
        state.selectedNet = action.payload;
      })
      .addCase(createSafetyNet.fulfilled, (state, action) => {
        state.isSubmitting = false;
        // The socket event for this same vault can land first: never list it twice.
        state.safetyNets = state.safetyNets.filter((n) => n._id !== action.payload._id);
        if (action.payload.deletedAt) {
          state.trashedNets.unshift(action.payload);
        } else {
          state.safetyNets.unshift(action.payload);
        }
      })
      .addCase(updateSafetyNet.fulfilled, (state, action) => {
        state.isSubmitting = false;
        const updated = action.payload;
        if (updated.deletedAt) {
          state.safetyNets = state.safetyNets.filter(
            (n) => n._id !== updated._id,
          );
          const tIdx = state.trashedNets.findIndex(
            (n) => n._id === updated._id,
          );
          if (tIdx !== -1) state.trashedNets[tIdx] = updated;
          else state.trashedNets.unshift(updated);
        } else {
          state.trashedNets = state.trashedNets.filter(
            (n) => n._id !== updated._id,
          );
          const index = state.safetyNets.findIndex(
            (n) => n._id === updated._id,
          );
          if (index !== -1) state.safetyNets[index] = updated;
          else state.safetyNets.unshift(updated);
        }
        if (state.selectedNet?._id === updated._id) {
          state.selectedNet = updated;
        }
      })
      .addCase(restoreSafetyNet.fulfilled, (state, action) => {
        state.isSubmitting = false;
        const restored = action.payload;
        state.trashedNets = state.trashedNets.filter(
          (n) => n._id !== restored._id,
        );
        const index = state.safetyNets.findIndex((n) => n._id === restored._id);
        if (index !== -1) state.safetyNets[index] = restored;
        else state.safetyNets.unshift(restored);
        if (state.selectedNet?._id === restored._id) {
          state.selectedNet = restored;
        }
      })
      .addCase(deleteSafetyNet.fulfilled, (state, action) => {
        state.isSubmitting = false;
        const { id, permanent } = action.payload;
        const target =
          state.safetyNets.find((n) => n._id === id) ||
          state.assignedNets.find((n) => n._id === id) ||
          state.selectedNet;

        state.safetyNets = state.safetyNets.filter((n) => n._id !== id);
        state.assignedNets = state.assignedNets.filter((n) => n._id !== id);

        if (permanent) {
          state.trashedNets = state.trashedNets.filter((n) => n._id !== id);
        } else {
          const nowIso = new Date().toISOString();
          const purgeIso = new Date(
            Date.now() + 90 * 24 * 60 * 60 * 1000,
          ).toISOString();
          const existingTrash = state.trashedNets.find((n) => n._id === id);
          const trashedItem: SafetyNet | undefined =
            existingTrash ||
            (target
              ? {
                  ...target,
                  deletedAt: target.deletedAt || nowIso,
                  purgeAfter: target.purgeAfter || purgeIso,
                }
              : undefined);
          if (trashedItem) {
            state.trashedNets = [
              trashedItem,
              ...state.trashedNets.filter((n) => n._id !== id),
            ];
          }
        }

        if (state.selectedNet?._id === id) state.selectedNet = null;
      })

      // Standard Matchers
      // Scoped to this slice's own thunks. These matchers used to match
      // every pending/rejected action in the app, so unrelated requests left
      // the Safety Net screen stuck loading or with "Save" disabled.
      .addMatcher(
        (action): action is AnyAction =>
          action.type.startsWith("safetyNet/") && action.type.endsWith("/pending"),
        (state, action) => {
          if (/^safetyNet\/(create|update|delete|restore)\//.test(action.type)) {
            state.isSubmitting = true;
          } else {
            state.loading = true;
          }
          state.error = null;
        },
      )
      .addMatcher(
        (action): action is AnyAction =>
          action.type.startsWith("safetyNet/") && action.type.endsWith("/rejected"),
        (state, action) => {
          state.loading = false;
          state.isSubmitting = false;
          state.error =
            (action.payload as string) || "An unexpected error occurred";
        },
      );
  },
});

export const {
  clearSafetyNetError,
  clearSelectedNet,
  upsertSafetyNetLocal,
  resetSafetyNetState,
} = safetyNetSlice.actions;
export default safetyNetSlice.reducer;

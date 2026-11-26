import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

// ... (Interfaces Comment and FamilyContent remain same)

export interface Comment {
    _id: string;
    user: {
        _id: string;
        firstName: string;
        lastName: string;
        profilePicture?: string;
    };
    text: string;
    createdAt: string;
}

export interface FamilyContent {
    _id: string;
    familyId: string;
    contentType: string;
    title: string;
    description?: string;
    images: { url: string; _id?: string }[];
    voiceNote?: {
        url: string;
        duration?: number;
    };
    likes: string[];
    comments: Comment[];
    // Mirrors the server's FamilyContent.metadata bag (all optional).
    metadata?: {
        visibility?: "private" | "family" | "personal" | "public";
        eventDate?: string;
        place?: string;
        deadline?: string;
        resolutionStatus?: string;
        taskStatus?: string;
        [key: string]: any;
    };
    videoUrl?: string;
    isOwner?: boolean;
    isNew?: boolean;
    creator: {
        _id: string;
        firstName: string;
        lastName: string;
        profilePicture?: string;
    };
    createdAt: string;
}

interface FamilyContentState {
    contents: FamilyContent[];
    /** "familyId:type" the `contents` list was last loaded for. */
    loadedKey: string | null;
    loading: boolean;
    error: string | null;
}

const initialState: FamilyContentState = {
    contents: [],
    loadedKey: null,
    loading: false,
    error: null,
};

// --- Async Thunks ---

export const fetchFamilyContent = createAsyncThunk(
    "familyContent/fetchByType",
    async ({ familyId, type }: { familyId: string; type: string }, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.get(`/family-content/family/${familyId}/${type}`);
            return res.data.contents;
        } catch (error: any) {
            return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to load content");
        }
    }
);

// Builds the multipart body shared by create/update. `images` entries are
// `{ uri, isRemote? }` — only local (newly picked) images are uploaded;
// remote ones are already on the server.
function buildContentFormData(payload: Record<string, any>) {
    const formData = new FormData();
    Object.keys(payload).forEach((key) => {
        const value = payload[key];
        if (key === "images") {
            (value || []).forEach((img: any) => {
                if (!img || img.isRemote || !img.uri) return;
                const uriParts = String(img.uri).split("/");
                const fileName = uriParts[uriParts.length - 1] || `image-${Date.now()}.jpg`;
                const ext = (fileName.split(".").pop() || "jpg").toLowerCase();
                formData.append("images", {
                    uri: img.uri,
                    name: fileName.includes(".") ? fileName : `${fileName}.jpg`,
                    type: img.mimeType || `image/${ext === "jpg" ? "jpeg" : ext}`,
                } as any);
            });
        } else if (key === "metadata" || key === "existingImages") {
            formData.append(key, JSON.stringify(value ?? (key === "metadata" ? {} : [])));
        } else if (value !== undefined && value !== null) {
            formData.append(key, String(value));
        }
    });
    return formData;
}

export const createFamilyContent = createAsyncThunk(
    "familyContent/create",
    async (payload: any, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post("/family-content", buildContentFormData(payload), {
                headers: { "Content-Type": "multipart/form-data" },
            });
            return res.data.content;
        } catch (error: any) {
            return rejectWithValue(
                error?.data?.message || error.response?.data?.message || "Failed to create content"
            );
        }
    }
);

/**
 * `existingImages` (optional): URLs of already-uploaded images to keep —
 * anything not listed is removed server-side. Omit it to leave images as-is.
 */
export const updateFamilyContent = createAsyncThunk(
    "familyContent/update",
    async ({ id, ...payload }: any, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.put(`/family-content/${id}`, buildContentFormData(payload), {
                headers: { "Content-Type": "multipart/form-data" },
            });
            return res.data.content;
        } catch (error: any) {
            return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to update content");
        }
    }
);

export const deleteFamilyContent = createAsyncThunk(
    "familyContent/delete",
    async (id: string, { rejectWithValue }) => {
        try {
            await axiosInstance.delete(`/family-content/${id}`);
            return id;
        } catch (error: any) {
            return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to delete content");
        }
    }
);

export const likeFamilyContent = createAsyncThunk(
    "familyContent/like",
    async (id: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post(`/family-content/content-content/${id}/like`);
            return { id, likes: res.data.likes };
        } catch (error: any) {
            return rejectWithValue(error?.data?.message || error.response?.data?.message || "Action failed");
        }
    }
);

export const addFamilyContentComment = createAsyncThunk(
    "familyContent/addComment",
    async ({ id, text }: { id: string; text: string }, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post(`/family-content/content-content/${id}/comment`, { text });
            return { id, comment: res.data.comment };
        } catch (error: any) {
            return rejectWithValue(error?.data?.message || error.response?.data?.message || "Failed to add comment");
        }
    }
);

const familyContentSlice = createSlice({
    name: "familyContent",
    initialState,
    reducers: {
        resetFamilyContent: () => initialState,
        // REAL-TIME OPTIMISTIC UI REDUCER
        toggleLikeOptimistic: (state, action: PayloadAction<{ id: string; userId: string }>) => {
            const content = state.contents.find((c) => c._id === action.payload.id);
            if (content) {
                const index = content.likes.indexOf(action.payload.userId);
                if (index !== -1) {
                    content.likes.splice(index, 1);
                } else {
                    content.likes.push(action.payload.userId);
                }
            }
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchFamilyContent.pending, (state, action) => {
                state.loading = true;
                state.error = null;
                const key = `${action.meta.arg.familyId}:${action.meta.arg.type}`;
                // Switching to another module: drop the previous module's list
                // so it never flashes under the wrong title.
                if (state.loadedKey !== key) state.contents = [];
            })
            .addCase(fetchFamilyContent.fulfilled, (state, action) => {
                state.loading = false;
                state.contents = action.payload || [];
                state.loadedKey = `${action.meta.arg.familyId}:${action.meta.arg.type}`;
            })
            .addCase(fetchFamilyContent.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })
            .addCase(createFamilyContent.fulfilled, (state, action) => {
                if (action.payload) state.contents.unshift(action.payload);
            })
            .addCase(updateFamilyContent.fulfilled, (state, action) => {
                if (!action.payload) return;
                const index = state.contents.findIndex((c) => c._id === action.payload._id);
                if (index !== -1) state.contents[index] = { ...state.contents[index], ...action.payload };
            })
            .addCase(deleteFamilyContent.fulfilled, (state, action) => {
                state.contents = state.contents.filter((c) => c._id !== action.payload);
            })
            .addCase(likeFamilyContent.fulfilled, (state, action) => {
                const content = state.contents.find((c) => c._id === action.payload.id);
                if (content && action.payload.likes) {
                    content.likes = action.payload.likes;
                }
            })
            .addCase(addFamilyContentComment.fulfilled, (state, action) => {
                const content = state.contents.find((c) => c._id === action.payload.id);
                if (content) {
                    content.comments.push(action.payload.comment);
                }
            });
    },
});

export const { resetFamilyContent, toggleLikeOptimistic } = familyContentSlice.actions;
export default familyContentSlice.reducer;
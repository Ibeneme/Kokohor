import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

export interface FamilyMember {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    isOnline?: any;
    profilePicture?: string;
}

export interface Family {
    _id: string;
    familyName: string;
    familyType: string;
    description: string;
    /** Family / group profile photo URL ("" when unset). */
    familyPhoto?: string;
    owner: FamilyMember[] | string[]; // ← now always an array
    members: FamilyMember[];
    pendingInvites?: string[];
    joinRequests?: FamilyMember[] | string[];
    inviteCode: string;
    createdAt: string;
    isMember?: boolean;
    isNotMember?: boolean;
    isInviteSent?: boolean;
    isJoinRequestSent?: boolean;
    invitationCode?: any;
    unreadSummary?: any;
    isOnline?: any;
    suspendedMembers?: string[];
    contentStatus?: any;
}

export interface InviteFamilyResponse {
    family: Family;
    isOwner: boolean;
}

interface FamilyState {
    families: Family[];
    selectedFamily: Family | null;
    joinRequests: FamilyMember[];
    inviteFamily: Family | null;
    inviteIsOwner: boolean;
    loading: boolean;
    error: string | null;
}

const initialState: FamilyState = {
    families: [],
    selectedFamily: null,
    joinRequests: [],
    inviteFamily: null,
    inviteIsOwner: false,
    loading: false,
    error: null,
};

// ======================
// ASYNC THUNKS
// ======================

export const createFamily = createAsyncThunk(
    "family/create",
    async (data: any, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post("/families", data);
            return res.data.family;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const suspendFamilyMember = createAsyncThunk<
    { familyId: string; userId: string; suspendedMembers: string[] },
    { familyId: string; userId: string },
    { rejectValue: string }
>("family/suspendMember", async ({ familyId, userId }, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.post(`/families/${familyId}/suspend/${userId}`);
        return { familyId, userId, suspendedMembers: res.data.suspendedMembers };
    } catch (err: any) {
        return rejectWithValue(err.response?.data?.message || "Failed to suspend user");
    }
});

export const unsuspendFamilyMember = createAsyncThunk<
    { familyId: string; userId: string; suspendedMembers: string[] },
    { familyId: string; userId: string },
    { rejectValue: string }
>("family/unsuspendMember", async ({ familyId, userId }, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.post(`/families/${familyId}/unsuspend/${userId}`);
        return { familyId, userId, suspendedMembers: res.data.suspendedMembers };
    } catch (err: any) {
        return rejectWithValue(err.response?.data?.message || "Failed to unsuspend user");
    }
});

export const getFamilies = createAsyncThunk(
    "family/getAll",
    async (_, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.get("/families");
            return res.data;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

/** Upload / replace the family photo (owner only). `uri` from expo-image-picker. */
export const updateFamilyPhoto = createAsyncThunk(
    "family/updatePhoto",
    async (
        { familyId, uri, mimeType }: { familyId: string; uri: string; mimeType?: string },
        { rejectWithValue }
    ) => {
        try {
            const name = uri.split("/").pop() || `family-${Date.now()}.jpg`;
            const ext = (name.split(".").pop() || "jpg").toLowerCase();
            const form = new FormData();
            form.append("photo", {
                uri,
                name: name.includes(".") ? name : `${name}.jpg`,
                type: mimeType || `image/${ext === "jpg" ? "jpeg" : ext}`,
            } as any);
            const res = await axiosInstance.put(`/families/${familyId}/photo`, form, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            return { familyId, familyPhoto: res.data.familyPhoto as string };
        } catch (err: any) {
            return rejectWithValue(err?.message || err.response?.data?.message || "Failed to update photo");
        }
    }
);

export const removeFamilyPhoto = createAsyncThunk(
    "family/removePhoto",
    async (familyId: string, { rejectWithValue }) => {
        try {
            await axiosInstance.delete(`/families/${familyId}/photo`);
            return { familyId, familyPhoto: "" };
        } catch (err: any) {
            return rejectWithValue(err?.message || "Failed to remove photo");
        }
    }
);

export const getFamilyById = createAsyncThunk(
    "family/getOne",
    async (id: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.get(`/families/${id}`);
            return res.data;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const getFamilyByInviteCode = createAsyncThunk(
    "family/getByInviteCode",
    async (code: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.get(`/families/invite/${code}`);
            return res.data as InviteFamilyResponse;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const updateFamily = createAsyncThunk(
    "family/update",
    async ({ id, data }: { id: string; data: any }, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.put(`/families/${id}`, data);
            return res.data.family;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

// ✅ Update Family Name only
export const updateFamilyName = createAsyncThunk<
    Family,
    { id: string; familyName: string },
    { rejectValue: string }
>("family/updateName", async ({ id, familyName }, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.put(`/families/${id}/name`, { familyName });
        return res.data.family;
    } catch (err: any) {
        return rejectWithValue(err.response?.data?.message || "Failed to update family name");
    }
});

// ✅ Leave / Exit Family
export const leaveFamily = createAsyncThunk<
    string,
    string,
    { rejectValue: string }
>("family/leave", async (familyId, { rejectWithValue }) => {
    try {
        await axiosInstance.post(`/families/${familyId}/leave`);
        return familyId;
    } catch (err: any) {
        return rejectWithValue(err.response?.data?.message || "Failed to leave family");
    }
});

// ✅ TRANSFER / ADD OWNERSHIP
export const transferOwnership = createAsyncThunk<
    { familyId: string; owners: string[] | FamilyMember[] },
    { familyId: string; newOwnerId: string },
    { rejectValue: string }
>("family/transferOwnership", async ({ familyId, newOwnerId }, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.post(`/families/${familyId}/transfer-ownership`, {
            newOwnerId,
        });
        return {
            familyId,
            owners: res.data.owners,
        };
    } catch (err: any) {
        return rejectWithValue(
            err.response?.data?.message || "Failed to transfer ownership"
        );
    }
});

export const sendInvite = createAsyncThunk<
    { message: string; familyId: string; userId: string },
    { familyId: string; userId: string },
    { rejectValue: string }
>("family/sendInvite", async ({ familyId, userId }, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.post(`/families/${familyId}/invite`, { userId });
        return {
            message: res.data.message,
            familyId,
            userId,
        };
    } catch (err: any) {
        return rejectWithValue(err.response?.data?.message || "Failed to send invite");
    }
});

export const deleteFamily = createAsyncThunk(
    "family/delete",
    async (id: string, { rejectWithValue }) => {
        try {
            await axiosInstance.delete(`/families/${id}`);
            return id;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const acceptInvite = createAsyncThunk(
    "family/acceptInvite",
    async (familyId: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post(`/families/${familyId}/accept`);
            return res.data.family;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const declineInvite = createAsyncThunk(
    "family/declineInvite",
    async (familyId: string, { rejectWithValue }) => {
        try {
            await axiosInstance.post(`/families/${familyId}/decline`);
            return familyId;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const requestToJoin = createAsyncThunk(
    "family/requestJoin",
    async (familyId: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post(`/families/${familyId}/request`);
            return res.data;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const getJoinRequests = createAsyncThunk(
    "family/getRequests",
    async (familyId: string, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.get(`/families/${familyId}/requests`);
            return res.data.joinRequests;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const acceptJoinRequest = createAsyncThunk(
    "family/acceptRequest",
    async (
        { familyId, userId }: { familyId: string; userId: string },
        { rejectWithValue }
    ) => {
        try {
            const res = await axiosInstance.post(
                `/families/${familyId}/requests/${userId}/accept`
            );
            return { family: res.data.family, userId };
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const declineJoinRequest = createAsyncThunk(
    "family/declineRequest",
    async (
        { familyId, userId }: { familyId: string; userId: string },
        { rejectWithValue }
    ) => {
        try {
            await axiosInstance.post(
                `/families/${familyId}/requests/${userId}/decline`
            );
            return userId;
        } catch (err: any) {
            return rejectWithValue(err.response?.data?.message);
        }
    }
);

export const replaceFamilyMembers = createAsyncThunk(
    "family/replaceMembers",
    async (
        { familyId, emails }: { familyId: string; emails: string[] },
        { rejectWithValue }
    ) => {
        try {
            const res = await axiosInstance.post(`/families/new-invite/send`, {
                emails,
                familyId,
            });
            return res.data.family as Family;
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message || "Failed to update family members"
            );
        }
    }
);


export const removeUser = createAsyncThunk<
    { familyId: string; family: Family },
    { familyId: string; userId: string },
    { rejectValue: string }
>(
    "family/removeUser",
    async ({ familyId, userId }, { rejectWithValue }) => {
        try {
            const res = await axiosInstance.post(`/families/${familyId}/remove-user`, {
                userId,
            });
            return {
                familyId,
                family: res.data.family,
            };
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message || "Failed to remove user"
            );
        }
    }
);

// ======================
// SLICE
// ======================

const familySlice = createSlice({
    name: "family",
    initialState,
    reducers: {
        clearFamilyError: (state) => {
            state.error = null;
        },
        clearSelectedFamily: (state) => {
            state.selectedFamily = null;
            state.joinRequests = [];
        },
    },
    extraReducers: (builder) => {
        builder
            // ===== fulfilled cases =====
            .addCase(updateFamilyPhoto.fulfilled, (state, action) => {
                const { familyId, familyPhoto } = action.payload;
                const f = state.families.find((x) => x._id === familyId);
                if (f) f.familyPhoto = familyPhoto;
                if (state.selectedFamily?._id === familyId) state.selectedFamily.familyPhoto = familyPhoto;
            })
            .addCase(removeFamilyPhoto.fulfilled, (state, action) => {
                const { familyId } = action.payload;
                const f = state.families.find((x) => x._id === familyId);
                if (f) f.familyPhoto = "";
                if (state.selectedFamily?._id === familyId) state.selectedFamily.familyPhoto = "";
            })
            .addCase(getFamilies.fulfilled, (state, action: PayloadAction<Family[]>) => {
                state.loading = false;
                state.families = action.payload;
            })
            .addCase(createFamily.fulfilled, (state, action: PayloadAction<Family>) => {
                state.loading = false;
                state.families.unshift(action.payload);
            })
            .addCase(
                getFamilyById.fulfilled,
                (state, action: PayloadAction<{ family: Family; isOwner: boolean }>) => {
                    state.loading = false;
                    state.selectedFamily = action.payload.family;
                }
            )
            .addCase(
                getFamilyByInviteCode.fulfilled,
                (state, action: PayloadAction<InviteFamilyResponse>) => {
                    state.loading = false;
                    state.inviteFamily = action.payload.family;
                    state.inviteIsOwner = action.payload.isOwner;
                }
            )
            .addCase(updateFamily.fulfilled, (state, action: PayloadAction<Family>) => {
                state.loading = false;
                const idx = state.families.findIndex((f) => f._id === action.payload._id);
                if (idx !== -1) state.families[idx] = action.payload;
                if (state.selectedFamily?._id === action.payload._id) {
                    state.selectedFamily = action.payload;
                }
            })

            // Update Family Name
            .addCase(updateFamilyName.fulfilled, (state, action: PayloadAction<Family>) => {
                state.loading = false;
                const idx = state.families.findIndex((f) => f._id === action.payload._id);
                if (idx !== -1) state.families[idx] = action.payload;
                if (state.selectedFamily?._id === action.payload._id) {
                    state.selectedFamily = action.payload;
                }
            })

            // Leave Family
            .addCase(leaveFamily.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.families = state.families.filter((f) => f._id !== action.payload);
                if (state.selectedFamily?._id === action.payload) {
                    state.selectedFamily = null;
                }
            })

            // ✅ TRANSFER OWNERSHIP
            .addCase(
                transferOwnership.fulfilled,
                (
                    state,
                    action: PayloadAction<{ familyId: string; owners: string[] | FamilyMember[] }>
                ) => {
                    state.loading = false;

                    const { familyId, owners } = action.payload;

                    // Update selectedFamily
                    if (state.selectedFamily?._id === familyId) {
                        state.selectedFamily.owner = owners as any;
                    }

                    // Update in families list
                    const idx = state.families.findIndex((f) => f._id === familyId);
                    if (idx !== -1) {
                        state.families[idx].owner = owners as any;
                    }
                }
            )

            .addCase(deleteFamily.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.families = state.families.filter((f) => f._id !== action.payload);
                state.selectedFamily = null;
            })
            .addCase(acceptInvite.fulfilled, (state, action: PayloadAction<Family>) => {
                state.loading = false;
                state.families.unshift(action.payload);
            })
            .addCase(getJoinRequests.fulfilled, (state, action: PayloadAction<FamilyMember[]>) => {
                state.loading = false;
                state.joinRequests = action.payload;
            })
            .addCase(
                acceptJoinRequest.fulfilled,
                (state, action: PayloadAction<{ family: Family; userId: string }>) => {
                    state.loading = false;
                    state.joinRequests = state.joinRequests.filter(
                        (r) => r._id !== action.payload.userId
                    );
                    state.selectedFamily = action.payload.family;
                }
            )
            .addCase(declineJoinRequest.fulfilled, (state, action: PayloadAction<string>) => {
                state.loading = false;
                state.joinRequests = state.joinRequests.filter((r) => r._id !== action.payload);
            })

            // Suspend / Unsuspend
            .addCase(
                suspendFamilyMember.fulfilled,
                (
                    state,
                    action: PayloadAction<{
                        familyId: string;
                        userId: string;
                        suspendedMembers: string[];
                    }>
                ) => {
                    state.loading = false;
                    if (state.selectedFamily?._id === action.payload.familyId) {
                        state.selectedFamily.suspendedMembers = action.payload.suspendedMembers;
                    }
                    const idx = state.families.findIndex((f) => f._id === action.payload.familyId);
                    if (idx !== -1) {
                        state.families[idx].suspendedMembers = action.payload.suspendedMembers;
                    }
                }
            )
            .addCase(
                unsuspendFamilyMember.fulfilled,
                (
                    state,
                    action: PayloadAction<{
                        familyId: string;
                        userId: string;
                        suspendedMembers: string[];
                    }>
                ) => {
                    state.loading = false;
                    if (state.selectedFamily?._id === action.payload.familyId) {
                        state.selectedFamily.suspendedMembers = action.payload.suspendedMembers;
                    }
                    const idx = state.families.findIndex((f) => f._id === action.payload.familyId);
                    if (idx !== -1) {
                        state.families[idx].suspendedMembers = action.payload.suspendedMembers;
                    }
                }
            )
            .addCase(
                removeUser.fulfilled,
                (
                    state,
                    action: PayloadAction<{ familyId: string; family: Family }>
                ) => {
                    state.loading = false;

                    const { familyId, family } = action.payload;

                    if (state.selectedFamily?._id === familyId) {
                        state.selectedFamily = family;
                    }

                    const idx = state.families.findIndex((f) => f._id === familyId);
                    if (idx !== -1) {
                        state.families[idx] = family;
                    }
                }
            )

            // ===== pending & rejected matchers =====
            .addMatcher(
                (action) => action.type.endsWith("/pending"),
                (state) => {
                    state.loading = true;
                    state.error = null;
                }
            )
            .addMatcher(
                (action) => action.type.endsWith("/rejected"),
                (state, action: PayloadAction<string>) => {
                    state.loading = false;
                    state.error = action.payload || "An unexpected error occurred";
                }
            );
    },
});

export const { clearFamilyError, clearSelectedFamily } = familySlice.actions;
export default familySlice.reducer;
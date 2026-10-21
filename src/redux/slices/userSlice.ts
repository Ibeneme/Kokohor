import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

interface NotificationPrefs {
    push: { enabled: boolean };
    email: { enabled: boolean };
    sms: { enabled: boolean };
    donationNotifications: boolean;
    withdrawalNotifications: boolean;
}

interface PrivacySettings {
    showNameInDonations: boolean;
    showContactDetailsToFamily: boolean;
}

export interface User {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    dateOfBirth: string;
    bio: string;
    profilePicture: string | null;
    isVerified: boolean;
    expoPushToken: string | null;
    voipPushToken?: string | null;
    notificationPreferences: NotificationPrefs;
    privacySettings: PrivacySettings;
    id?: any;
    isOnline?: boolean;
    passcode?: string | null;
    securityQuestion?: string | null;
}

interface AppUpdateInfo {
    platform: string;
    currentVersion: string;
    latestVersion: string;
    hasUpdate: boolean;
    title: string;
    description: string;
    updateUrl: string;
    forceUpdate: boolean;
}

interface UserState {
    user: User | null;
    allUsers: User[];
    selectedUser: User | null;
    loading: boolean;
    error: string | null;
    updateSuccess: boolean;
    passcodeLocked: boolean;
    requiresSecurityQuestion: boolean;
    securityQuestionPrompt: string | null;
    appUpdateInfo: AppUpdateInfo | null; // <-- Added state for app updates
}

const initialState: UserState = {
    user: null,
    allUsers: [],
    selectedUser: null,
    loading: false,
    error: null,
    updateSuccess: false,
    passcodeLocked: false,
    requiresSecurityQuestion: false,
    securityQuestionPrompt: null,
    appUpdateInfo: null, // <-- Initialized state
};

/** THUNKS **/

export const updateProfilePicture = createAsyncThunk(
    "user/updateProfilePicture",
    async (imageAsset: any, { rejectWithValue }) => {
        try {
            const formData = new FormData();
            formData.append("image", {
                uri: imageAsset.uri,
                name: imageAsset.name || `profile_${Date.now()}.jpg`,
                type: imageAsset.type || "image/jpeg",
            } as any);

            const response = await axiosInstance.patch("/users/profile-picture", formData, {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            });

            return response.data.user;
        } catch (error: any) {
            return rejectWithValue(
                error.response?.data?.message || "Failed to upload profile picture"
            );
        }
    }
);

export const fetchUserProfile = createAsyncThunk(
    "user/fetchProfile",
    async (_, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.get("/users/profile");
            return response.data.user;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to fetch profile");
        }
    }
);

export const fetchAllUsers = createAsyncThunk(
    "user/fetchAllUsers",
    async (_, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.get("/users");
            return response.data.users;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to fetch users");
        }
    }
);

export const fetchUserById = createAsyncThunk(
    "user/fetchById",
    async (userId: string, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.get(`/users/${userId}`);
            return response.data.user;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to fetch user");
        }
    }
);

export const updateUserProfile = createAsyncThunk(
    "user/updateProfile",
    async (userData: Partial<User>, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.patch("/users/profile", userData);
            return response.data.user;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to update profile");
        }
    }
);

export const updatePushTokenOnly = createAsyncThunk(
    "user/updatePushTokenOnly",
    async (token: string, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.patch("/users/push-token", { expoPushToken: token });
            return response.data.expoPushToken;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to update push token");
        }
    }
);

export const updateVoipPushToken = createAsyncThunk(
    "user/updateVoipPushToken",
    async (voipPushToken: string, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.post("/users/voip-token", { voipPushToken });
            return response.data.voipPushToken;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.error || "Failed to save VoIP token");
        }
    }
);

export const setUserPasscode = createAsyncThunk(
    "user/setUserPasscode",
    async (payload: { passcode: string; backupQuestion: string; backupAnswer: string }, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.post("/users/set-passcode", payload);
            return response.data.message;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to set passcode");
        }
    }
);

export const editUserPasscode = createAsyncThunk(
    "user/editUserPasscode",
    async (payload: { currentPasscode: string; newPasscode?: string; newBackupQuestion?: string; newBackupAnswer?: string }, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.patch("/users/edit-passcode", payload);
            return response.data.message;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to edit passcode");
        }
    }
);

export const verifyUserPasscode = createAsyncThunk(
    "user/verifyUserPasscode",
    async (payload: { passcode?: string; securityAnswer?: string }, { rejectWithValue }) => {
        try {
            const response = await axiosInstance.post("/users/verify-passcode", payload);
            return response.data;
        } catch (error: any) {
            return rejectWithValue(error.response?.data || { message: "Verification failed" });
        }
    }
);

export const updateNotificationSettings = createAsyncThunk(
    "user/updateNotificationSettings",
    async (settingsUpdate: any, { rejectWithValue }) => {
        try {
            const payload = settingsUpdate.data ? settingsUpdate.data : settingsUpdate;
            const response = await axiosInstance.patch("/users/profile", payload);
            return response.data.user;
        } catch (error: any) {
            return rejectWithValue(error.response?.data?.message || "Failed to update settings");
        }
    }
);

// New Check App Update Thunk
// New Check App Update Thunk
export const checkAppUpdate = createAsyncThunk(
    "user/checkAppUpdate",
    async (payload: { platform: string; currentVersion: number }, { rejectWithValue }) => {
        try {
            console.log("🚀 [checkAppUpdate Thunk] Dispatching update check request:", {
                platform: payload.platform,
                currentVersion: payload.currentVersion,
            });

            const response = await axiosInstance.get(`/auth/check-update`, {
                params: {
                    platform: payload.platform,
                    currentVersion: payload.currentVersion,
                },
            });

            console.log("✅ [checkAppUpdate Thunk] Received successful response:", response.data);
            return response.data as AppUpdateInfo;
        } catch (error: any) {
            const errorMessage = error.response?.data?.error || "Failed to check app update";
            console.error("🔥 [checkAppUpdate Thunk] Error checking for update:", errorMessage);
            console.error("   Full error details:", error.response?.data || error.message);
            return rejectWithValue(errorMessage);
        }
    }
);

/** SLICE **/

const userSlice = createSlice({
    name: "user",
    initialState,
    reducers: {
        setUser: (state, action: PayloadAction<User>) => {
            state.user = action.payload;
        },
        clearUserError: (state) => {
            state.error = null;
            state.updateSuccess = false;
        },
        logoutUser: (state) => {
            state.user = null;
            state.allUsers = [];
            state.selectedUser = null;
            state.error = null;
            state.updateSuccess = false;
            state.passcodeLocked = false;
            state.requiresSecurityQuestion = false;
            state.securityQuestionPrompt = null;
            state.appUpdateInfo = null;
        },
    },
    extraReducers: (builder) => {
        builder
            // 1. ADD CASES FIRST (Before any matchers)
            .addCase(verifyUserPasscode.rejected, (state, action: any) => {
                state.loading = false;
                const errData = action.payload;
                state.error = errData?.message || "Verification failed";

                if (errData?.requiresSecurityQuestion) {
                    state.requiresSecurityQuestion = true;
                    state.securityQuestionPrompt = errData.securityQuestion;
                }
                if (errData?.locked) {
                    state.passcodeLocked = true;
                    state.user = null; // Forces logout state
                }
            })
            // 2. MATCHERS AFTER ADD CASES
            .addMatcher(
                (action) => action.type.startsWith("user/") && action.type.endsWith("/pending"),
                (state) => {
                    state.loading = true;
                    state.error = null;
                    state.updateSuccess = false;
                }
            )
            .addMatcher(
                (action) => action.type === fetchAllUsers.fulfilled.type,
                (state, action: PayloadAction<User[]>) => {
                    state.loading = false;
                    state.allUsers = action.payload;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) => action.type === fetchUserById.fulfilled.type,
                (state, action: PayloadAction<User>) => {
                    state.loading = false;
                    state.selectedUser = action.payload;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) => action.type === checkAppUpdate.fulfilled.type,
                (state, action: PayloadAction<AppUpdateInfo>) => {
                    state.loading = false;
                    state.appUpdateInfo = action.payload;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) =>
                    action.type === setUserPasscode.fulfilled.type ||
                    action.type === editUserPasscode.fulfilled.type ||
                    action.type === verifyUserPasscode.fulfilled.type,
                (state) => {
                    state.loading = false;
                    state.updateSuccess = true;
                    state.requiresSecurityQuestion = false;
                    state.securityQuestionPrompt = null;
                    state.passcodeLocked = false;
                }
            )
            .addMatcher(
                (action) =>
                    action.type.startsWith("user/") &&
                    action.type.endsWith("/fulfilled") &&
                    !action.type.includes("fetchAllUsers") &&
                    !action.type.includes("fetchById") &&
                    !action.type.includes("updatePushTokenOnly") &&
                    !action.type.includes("updateVoipPushToken") &&
                    !action.type.includes("setUserPasscode") &&
                    !action.type.includes("editUserPasscode") &&
                    !action.type.includes("verifyUserPasscode") &&
                    !action.type.includes("checkAppUpdate"),
                (state, action: PayloadAction<User>) => {
                    state.loading = false;
                    state.user = action.payload;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) => action.type === updatePushTokenOnly.fulfilled.type,
                (state, action: PayloadAction<string>) => {
                    if (state.user) {
                        state.user.expoPushToken = action.payload;
                    }
                    state.loading = false;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) => action.type === updateVoipPushToken.fulfilled.type,
                (state, action: PayloadAction<string>) => {
                    if (state.user) {
                        state.user.voipPushToken = action.payload;
                    }
                    state.loading = false;
                    state.updateSuccess = true;
                }
            )
            .addMatcher(
                (action) => action.type.startsWith("user/") && action.type.endsWith("/rejected") && action.type !== verifyUserPasscode.rejected.type,
                (state, action) => {
                    state.loading = false;
                    state.error = action.payload as string;
                    state.updateSuccess = false;
                }
            );
    },
});

export const { setUser, clearUserError, logoutUser } = userSlice.actions;
export default userSlice.reducer;
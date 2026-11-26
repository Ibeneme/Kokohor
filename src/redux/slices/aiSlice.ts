// src/redux/slices/aiSlice.ts
import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";
import { removeAuthToken } from "../services/secureStore";

// ─── Types ───────────────────────────────────────────────────────────────
export interface AiMessage {
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: string;
}

export interface AiCredits {
    used: number;
    remaining: number;
    limit: number;
    resetsAt?: string;
}

interface AiState {
    messages: AiMessage[];
    credits: AiCredits | null;
    loading: boolean;
    asking: boolean;
    error: string | null;
    limitReached: boolean;
}

const initialState: AiState = {
    messages: [],
    credits: null,
    loading: false,
    asking: false,
    error: null,
    limitReached: false,
};

// ─── Async Thunks ────────────────────────────────────────────────────────

// ASK AI

export const logout = createAsyncThunk(
    "auth/logout",
    async (userId: string | undefined, { rejectWithValue }) => {
        try {
            // Tell the server to set isOnline = false
            if (userId) {
                try {
                    await axiosInstance.post("/auth/logout", { userId });
                } catch (e) {
                    // Don't block local logout if the network call fails
                    console.warn("Server logout failed (continuing local cleanup):", e);
                }
            }

            await removeAuthToken();
            return;
        } catch (err: any) {
            // Still clear local auth even if something unexpected fails
            await removeAuthToken();
            return rejectWithValue(err?.message || "Logout failed");
        }
    }
);

export const askAi = createAsyncThunk<
    {
        answer: string;
        remaining: number;
        limit: number;
    },
    { familyId: string; question: string },
    { rejectValue: any }
>("ai/ask", async ({ familyId, question }, { rejectWithValue }) => {
    try {
        console.log("📡 API CALL → /ai/analyze");

        const res = await axiosInstance.post("/ai/analyze", {
            familyId,
            question,
        });

        console.log("📥 RAW RESPONSE:", res.data);

        return {
            answer: res.data.answer,
            remaining: res.data.remaining, // ✅ FIXED
            limit: res.data.limit,
        };
    } catch (err: any) {
        console.log("❌ API ERROR:", err?.response?.data);

        if (err.response?.data?.limitReached) {
            return rejectWithValue({
                message: "Daily limit reached",
                limitReached: true,
            });
        }

        return rejectWithValue({
            message: err.response?.data?.message || "Failed to get AI response",
        });
    }
});

// GET CREDITS
export const getAiCredits = createAsyncThunk<
    AiCredits,
    void,
    { rejectValue: string }
>("ai/getCredits", async (_, { rejectWithValue }) => {
    try {
        const res = await axiosInstance.get("/ai/credits");

        console.log("📊 CREDIT RESPONSE:", res.data);

        return {
            used: res.data.used ?? (res.data.limit - res.data.remaining),
            remaining: res.data.remaining,
            limit: res.data.limit,
            resetsAt: res.data.resetsAt,
        };
    } catch (err: any) {
        return rejectWithValue(
            err.response?.data?.message || "Failed to fetch AI credits"
        );
    }
});

// ─── Slice ───────────────────────────────────────────────────────────────
const aiSlice = createSlice({
    name: "ai",
    initialState,
    reducers: {
        clearAiError: (state) => {
            state.error = null;
        },

        clearAiChat: (state) => {
            state.messages = [];
            state.error = null;
            state.limitReached = false;
        },

        addUserMessage: (state, action: PayloadAction<string>) => {
            state.messages.push({
                id: Date.now().toString() + "-user",
                role: "user",
                content: action.payload,
                timestamp: new Date().toISOString(),
            });
        },

        resetLimitReached: (state) => {
            state.limitReached = false;
        },

        // Used by SanctuaryAI when the server reports the daily limit.
        setLimitReached: (state, action: PayloadAction<boolean>) => {
            state.limitReached = action.payload;
        },

        // ✅ IMPORTANT: manual credit sync
        setCredits: (state, action: PayloadAction<{ remaining: number; limit: number }>) => {
            console.log("🧠 setCredits CALLED:", action.payload);

            state.credits = {
                used: action.payload.limit - action.payload.remaining,
                remaining: action.payload.remaining,
                limit: action.payload.limit,
            };

            if (action.payload.remaining <= 0) {
                state.limitReached = true;
            }
        },
    },

    extraReducers: (builder) => {
        builder
            // ── ASK AI ──
            .addCase(askAi.pending, (state) => {
                console.log("⏳ askAi.pending");
                state.asking = true;
                state.error = null;
            })

            .addCase(askAi.fulfilled, (state, action) => {
                console.log("✅ askAi.fulfilled:", action.payload);

                state.asking = false;

                // ADD AI MESSAGE
                state.messages.push({
                    id: Date.now().toString() + "-ai",
                    role: "assistant",
                    content: action.payload.answer,
                    timestamp: new Date().toISOString(),
                });

                // ✅ UPDATE CREDITS DIRECTLY
                state.credits = {
                    used: action.payload.limit - action.payload.remaining,
                    remaining: action.payload.remaining,
                    limit: action.payload.limit,
                };

                if (action.payload.remaining <= 0) {
                    console.log("🚫 LIMIT HIT");
                    state.limitReached = true;
                }
            })

            .addCase(askAi.rejected, (state, action: any) => {
                console.log("❌ askAi.rejected:", action.payload);

                state.asking = false;
                state.error = action.payload?.message || "Something went wrong";

                if (action.payload?.limitReached) {
                    state.limitReached = true;
                }
            })

            // ── GET CREDITS ──
            .addCase(getAiCredits.pending, (state) => {
                state.loading = true;
                state.error = null;
            })

            .addCase(getAiCredits.fulfilled, (state, action) => {
                console.log("📊 getAiCredits.fulfilled:", action.payload);

                state.loading = false;
                state.credits = action.payload;

                if (action.payload.remaining <= 0) {
                    state.limitReached = true;
                }
            })

            .addCase(getAiCredits.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload || "Failed to load credits";
            }).addCase(logout.pending, (state) => {
                state.loading = true;
            })
            .addCase(logout.fulfilled, (state) => {
                state.loading = false;
                // state.user = null;
                // state.token = null;
                // state.isAuthenticated = false;
                // state.error = null;
                // state.unverifiedEmail = null;
            })
            .addCase(logout.rejected, (state) => {
                // Local cleanup still happened — treat as logged out
               // state.loading = false;
                // state.user = null;
                // state.token = null;
                // state.isAuthenticated = false;
                // state.error = null;
                // state.unverifiedEmail = null;
            });
    },
});

export const {
    clearAiError,
    clearAiChat,
    addUserMessage,
    resetLimitReached,
    setLimitReached,
    setCredits,
} = aiSlice.actions;

export default aiSlice.reducer;
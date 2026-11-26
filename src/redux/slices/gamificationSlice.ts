import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

// The server is inconsistent about this field name: the REST
// `getBalance`/`routes/kokohor/gamification.routes.js` response returns the
// raw GamificationAccount shape, keyed `user` (an id, not populated); the
// `kokohor:gamification:update` socket push (services/kokohor/
// gamificationService.js's `award()`) instead emits `userId`. Both thunks
// below normalize to `userId` so the rest of the app only ever deals with
// one field name — see the `user: _user, ...rest` destructure in the
// fetch thunks.
export interface GamificationBalance {
  userId: string;
  stars: number;
  credits: number;
  history?: Array<{
    action: string;
    stars: number;
    credits: number;
    relatedId?: string;
    familyId?: string;
    createdAt: string;
  }>;
}

// Matches gamificationService.leaderboard()'s mapped shape exactly: `user`
// is the populated User sub-document (firstName/lastName/profilePicture),
// not a flat set of fields.
export interface LeaderboardEntry {
  rank: number;
  user: {
    _id: string;
    firstName?: string;
    lastName?: string;
    profilePicture?: string;
  };
  stars: number;
  credits: number;
}

interface GamificationState {
  balance: GamificationBalance | null;
  // Other users' balances, e.g. shown on a profile card — keyed by userId
  // so viewing several profiles in a session never overwrites "my" balance.
  balancesByUserId: Record<string, GamificationBalance>;
  leaderboard: LeaderboardEntry[];
  leaderboardScope: "global" | "family";
  leaderboardFamilyId: string | null;
  loading: boolean;
  error: string | null;
}

const initialState: GamificationState = {
  balance: null,
  balancesByUserId: {},
  leaderboard: [],
  leaderboardScope: "global",
  leaderboardFamilyId: null,
  loading: false,
  error: null,
};

// Raw shape returned by both balance endpoints: `user` is an id (a bare
// ObjectId when the account exists, per GamificationAccount.js; the same
// field name is also what the service's zero-balance fallback object uses).
type RawBalance = { user: string; stars: number; credits: number; history?: any[] };

function normalizeBalance(raw: RawBalance): GamificationBalance {
  return { userId: String(raw.user), stars: raw.stars, credits: raw.credits, history: raw.history };
}

export const fetchMyBalance = createAsyncThunk(
  "gamification/fetchMyBalance",
  async (_: void, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/gamification/balance");
      return normalizeBalance(res.data.balance as RawBalance);
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch balance");
    }
  }
);

export const fetchUserBalance = createAsyncThunk(
  "gamification/fetchUserBalance",
  async (userId: string, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get(`/gamification/balance/${userId}`);
      return { userId, balance: normalizeBalance(res.data.balance as RawBalance) };
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch balance");
    }
  }
);

export const fetchLeaderboard = createAsyncThunk(
  "gamification/fetchLeaderboard",
  async (
    args: { scope?: "global" | "family"; familyId?: string; limit?: number } = {},
    { rejectWithValue }
  ) => {
    try {
      const { scope = "global", familyId, limit } = args;
      const res = await axiosInstance.get("/gamification/leaderboard", {
        params: { scope, familyId, limit },
      });
      return { scope, familyId: familyId || null, leaderboard: res.data.leaderboard as LeaderboardEntry[] };
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch leaderboard");
    }
  }
);

const gamificationSlice = createSlice({
  name: "gamification",
  initialState,
  reducers: {
    clearGamificationError: (state) => {
      state.error = null;
    },
    // Dispatched from the gamification socket push (see
    // services/kokohor/gamificationService.js's `award()`, which emits to
    // the awarded user's `user:<id>` room) so a balance updates live
    // without the screen needing to re-poll /gamification/balance.
    gamificationBalanceReceived: (state, action: PayloadAction<GamificationBalance>) => {
      if (state.balance && state.balance.userId === action.payload.userId) {
        state.balance = action.payload;
      } else if (!state.balance) {
        state.balance = action.payload;
      }
      state.balancesByUserId[action.payload.userId] = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMyBalance.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchMyBalance.fulfilled, (state, action) => {
        state.loading = false;
        state.balance = action.payload;
      })
      .addCase(fetchMyBalance.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })

      .addCase(fetchUserBalance.fulfilled, (state, action) => {
        state.balancesByUserId[action.payload.userId] = action.payload.balance;
      })

      .addCase(fetchLeaderboard.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchLeaderboard.fulfilled, (state, action) => {
        state.loading = false;
        state.leaderboard = action.payload.leaderboard;
        state.leaderboardScope = action.payload.scope;
        state.leaderboardFamilyId = action.payload.familyId;
      })
      .addCase(fetchLeaderboard.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const { clearGamificationError, gamificationBalanceReceived } = gamificationSlice.actions;
export default gamificationSlice.reducer;

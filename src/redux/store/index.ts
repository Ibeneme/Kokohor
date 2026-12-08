// src/store/index.ts
import { configureStore, combineReducers, Action } from "@reduxjs/toolkit";
import authReducer from "../slices/authSlice";
import familyReducer from "../slices/familySlice";
import featureSlice from "../slices/featureSlice";
import newsSlice from "../slices/newsSlice";
import taskSlice from "../slices/taskSlice";
import reportSlice from "../slices/reportSlice";
import suggestionSlice from "../slices/suggestionSlice";
import pollSlice from "../slices/pollSlice";
import notificationSlice from "../slices/notificationSlice";
import userSlice from "../slices/userSlice";
import donationSlice from "../slices/donationSlice";
import familyContentSlice from "../slices/familyContentSlice";
import familyMemberSlice from "../slices/familyMemberSlice";
import safetyNet from "../slices/safetyNet";
import notesSlice from "../slices/notesSlice";
import aiSlice from "../slices/aiSlice";
import feedSlice from "../slices/feedSlice";
import gamificationSlice from "../slices/gamificationSlice";
import moderationSlice from "../slices/moderationSlice";
import statusSlice from "../slices/statusSlice";
import {
    HYDRATE_FROM_CACHE,
    offlinePersistMiddleware,
    type HydrateAction,
} from "../offlinePersist";

/**
 * Dispatched when switching accounts (or signing out) to wipe every slice
 * back to its initial state.
 *
 * This is handled at the ROOT reducer rather than slice-by-slice on purpose:
 * one account's families, feed, chats, statuses, notes, safety nets, moderation
 * lists and notifications must never bleed into the next account's session, and a
 * hand-maintained list of slices to clear would silently miss any slice
 * added later.
 */
export const RESET_ALL_STATE = "app/resetAllState";
export const resetAllState = (): Action<string> => ({ type: RESET_ALL_STATE });

const combinedReducer = combineReducers({
    auth: authReducer,
    family: familyReducer,
    features: featureSlice,
    news: newsSlice,
    tasks: taskSlice,
    reports: reportSlice,
    suggestions: suggestionSlice,
    polls: pollSlice,
    notifications: notificationSlice,
    user: userSlice,
    donations: donationSlice,
    familyContent: familyContentSlice,
    familyMembers: familyMemberSlice,
    safetyNet: safetyNet,
    notes: notesSlice,
    ai: aiSlice,
    // Additive — the unified /api/v1/feed + /api/v1/gamification surface
    // (see src/redux/slices/feedSlice.ts / gamificationSlice.ts).
    feed: feedSlice,
    gamification: gamificationSlice,
    moderation: moderationSlice,
    status: statusSlice,
});

/**
 * Passing `undefined` as state makes every slice fall back to its own
 * initialState, so one action clears the whole tree.
 */
const rootReducer = (
    state: ReturnType<typeof combinedReducer> | undefined,
    action: Action<string>
): ReturnType<typeof combinedReducer> => {
    if (action.type === RESET_ALL_STATE) {
        return combinedReducer(undefined, action);
    }
    /**
     * Restores cached slices on boot (and after an account switch).
     *
     * Handled here, at the root, for the same reason RESET_ALL_STATE is:
     * a hand-maintained hydrate case in each slice would be missed by any
     * slice added later, and the omission would only show up offline.
     *
     * Each cached slice is MERGED over the slice's own initialState rather
     * than replacing it, so a key the cache predates (a field added in a
     * later app version) keeps its default instead of arriving undefined.
     */
    if (action.type === HYDRATE_FROM_CACHE) {
        const base = combinedReducer(state, { type: "@@offline/probe" });
        const cached = (action as HydrateAction).payload || {};
        const merged: Record<string, unknown> = { ...base };
        for (const [slice, value] of Object.entries(cached)) {
            if (!(slice in base)) continue; // a slice that no longer exists
            if (!value || typeof value !== "object") continue;
            merged[slice] = {
                ...(base as Record<string, any>)[slice],
                ...(value as Record<string, unknown>),
            };
        }
        return merged as ReturnType<typeof combinedReducer>;
    }
    return combinedReducer(state, action);
};

export const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({
            // The cached slices hold ISO date strings and plain objects, but
            // the feed carries large arrays; the serializable check walks
            // every one of them on every action and is a measurable cost on
            // a long thread. Correctness is unaffected.
            serializableCheck: false,
            immutableCheck: false,
        }).concat(offlinePersistMiddleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
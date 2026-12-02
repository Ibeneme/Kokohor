// src/store/index.ts
import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../slices/authSlice";
import familyReducer from '../slices/familySlice'
import featureSlice from "../slices/featureSlice";
import newsSlice from "../slices/newsSlice";
import taskSlice from "../slices/taskSlice";
import reportSlice from "../slices/reportSlice";
import suggestionSlice from "../slices/suggestionSlice";
import pollSlice from "../slices/pollSlice";
import notificationSlice from "../slices/notificationSlice";
import userSlice from "../slices/userSlice";
import donationSlice from "../slices/donationSlice";
import familyContentSlice from '../slices/familyContentSlice'
import familyMemberSlice from "../slices/familyMemberSlice";
import safetyNet from "../slices/safetyNet";
import aiSlice from "../slices/aiSlice";
import feedSlice from "../slices/feedSlice";
import gamificationSlice from "../slices/gamificationSlice";
import moderationSlice from "../slices/moderationSlice";
import statusSlice from "../slices/statusSlice";

export const store = configureStore({
    reducer: {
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
        ai: aiSlice,
        // Additive — the unified /api/v1/feed + /api/v1/gamification surface
        // (see src/redux/slices/feedSlice.ts / gamificationSlice.ts). None of
        // the 14 slices above were touched.
        feed: feedSlice,
        gamification: gamificationSlice,
        moderation: moderationSlice,
        status: statusSlice,
    },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
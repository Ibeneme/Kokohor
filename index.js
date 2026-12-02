/**
 * App entry point.
 *
 * Background handlers MUST be registered here, at the top level of the
 * bundle, before expo-router loads. When a push arrives while the app is
 * closed, Android starts the JavaScript bundle without opening any screen;
 * code that is only imported from app/_layout.tsx never runs in that case,
 * so the incoming-call push had no handler and the phone never rang.
 *
 *  - expo-notifications background task (incoming_call / call_cancelled)
 *  - notifee background events (Accept / Decline on the call notification)
 *  - notifee foreground-service runner (keeps calls alive in background)
 */
import "./src/services/Callbackground";
import "expo-router/entry";

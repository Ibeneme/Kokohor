const { withAndroidManifest, AndroidConfig } = require("@expo/config-plugins");

/**
 * Lets an incoming call take over a LOCKED Android phone.
 *
 * The call notification already carries a full-screen intent
 * (src/services/callNotifications.ts) and the app holds
 * USE_FULL_SCREEN_INTENT, but the activity it launches had neither
 * `showWhenLocked` nor `turnScreenOn`. So on a locked phone Android started
 * the app *behind* the lock screen: the screen lit up showing the keyguard
 * and a notification row, never the full ringing screen with
 * Accept / Decline.
 *
 * With these two flags the main activity is drawn over the keyguard and
 * wakes the screen when it is started by that intent. Needs a new native
 * Android build to take effect.
 */
module.exports = function withCallLockScreen(config) {
  return withAndroidManifest(config, (cfg) => {
    try {
      const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
      activity.$["android:showWhenLocked"] = "true";
      activity.$["android:turnScreenOn"] = "true";
    } catch (err) {
      console.warn("[withCallLockScreen] main activity not found:", err.message);
    }
    return cfg;
  });
};

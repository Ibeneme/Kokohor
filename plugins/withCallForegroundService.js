const { withAndroidManifest } = require("@expo/config-plugins");

/**
 * Declares notifee's foreground service with the microphone
 * types (required on Android 14+). Without it, Android cuts the microphone
 * as soon as the app is backgrounded or the screen locks during a call —
 * see src/services/callForegroundService.ts.
 */
module.exports = function withCallForegroundService(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const app = manifest.application?.[0];
    if (!app) return cfg;
    app.service = app.service || [];
    const name = "app.notifee.core.ForegroundService";
    let svc = app.service.find((s) => s.$?.["android:name"] === name);
    if (!svc) {
      svc = { $: { "android:name": name } };
      app.service.push(svc);
    }
    svc.$["android:exported"] = "false";
    svc.$["android:foregroundServiceType"] = "microphone";
    svc.$["tools:replace"] = "android:foregroundServiceType";
    return cfg;
  });
};

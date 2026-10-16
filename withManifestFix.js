// withManifestFix.js
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withManifestFix(config) {
  return withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults;

    // Ensure tools namespace exists on <manifest>
    if (!androidManifest.manifest.$) {
      androidManifest.manifest.$ = {};
    }
    androidManifest.manifest.$["xmlns:tools"] =
      "http://schemas.android.com/tools";

    // Find main application block
    const application = androidManifest.manifest.application?.[0];
    if (application) {
      if (!application["meta-data"]) {
        application["meta-data"] = [];
      }

      // Find existing metadata entry for default notification color
      const existingMeta = application["meta-data"].find(
        (item) =>
          item.$?.["android:name"] ===
          "com.google.firebase.messaging.default_notification_color"
      );

      if (existingMeta) {
        existingMeta.$["tools:replace"] = "android:resource";
      } else {
        application["meta-data"].push({
          $: {
            "android:name":
              "com.google.firebase.messaging.default_notification_color",
            "android:resource": "@color/notification_icon_color",
            "tools:replace": "android:resource",
          },
        });
      }
    }

    return config;
  });
};

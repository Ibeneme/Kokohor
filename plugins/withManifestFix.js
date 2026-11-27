const { withAndroidManifest } = require("@expo/config-plugins");

// expo-notifications and @react-native-firebase/messaging both declare the
// Firebase default-notification meta-data. Marking ours with tools:replace
// lets the manifest merger keep the app's value instead of failing.
const FIREBASE_META = [
  {
    name: "com.google.firebase.messaging.default_notification_color",
    attr: "android:resource",
    fallback: "@color/notification_icon_color",
  },
  {
    name: "com.google.firebase.messaging.default_notification_channel_id",
    attr: "android:value",
    fallback: "default", // matches expo-notifications "defaultChannel" in app.json
  },
  {
    name: "com.google.firebase.messaging.default_notification_icon",
    attr: "android:resource",
    fallback: null, // only patched if already present
  },
];

module.exports = function withManifestFix(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";

    const application = manifest.application?.[0];
    if (!application) return config;
    application["meta-data"] = application["meta-data"] || [];
    const metas = application["meta-data"];

    for (const { name, attr, fallback } of FIREBASE_META) {
      const existing = metas.filter((m) => m.$?.["android:name"] === name);

      if (existing.length) {
        // Keep one entry only, marked to override the library's value.
        const keep = existing[0];
        keep.$["tools:replace"] = attr;
        for (const dup of existing.slice(1)) metas.splice(metas.indexOf(dup), 1);
      } else if (fallback) {
        metas.push({
          $: { "android:name": name, [attr]: fallback, "tools:replace": attr },
        });
      }
    }

    return config;
  });
};

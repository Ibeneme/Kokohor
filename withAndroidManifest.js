// In your custom config plugin:
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withManifestFix(config) {
  return withAndroidManifest(config, (config) => {
    const mainManifest = config.modResults.manifest;
    if (!mainManifest["uses-permission"]) {
      mainManifest["uses-permission"] = [];
    }
    mainManifest["uses-permission"] = mainManifest["uses-permission"].filter(
      (p) => p.$["android:name"] !== "android.permission.USE_FULL_SCREEN_INTENT"
    );
    return config;
  });
};

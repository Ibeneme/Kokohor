const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Web only: native modules with no browser build use a stand-in.
const WEB_SHIMS = {
  "@livekit/react-native-webrtc": "webrtc.js",
  "react-native-incall-manager": "incall-manager.js",
  "@notifee/react-native": "notifee.js",
  "react-native-webview": "webview.js",
  "@react-native-community/datetimepicker": "datetimepicker.js",
};
config.resolver.resolveRequest = (context, name, platform) =>
  platform === "web" && WEB_SHIMS[name]
    ? { type: "sourceFile", filePath: path.join(__dirname, "web-shims", WEB_SHIMS[name]) }
    : context.resolveRequest(context, name, platform);

module.exports = withNativeWind(config, { input: "./global.css" });

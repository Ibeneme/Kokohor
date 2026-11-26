import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Application from "expo-application";

/**
 * The app's version, read from what was built from app.json — never
 * hard-coded anywhere else. Bump `expo.version` (e.g. "33.0.0") in app.json
 * and every check follows.
 *
 *  - versionName: "32.0.0" — the installed binary's version (native), falling
 *    back to app.json's expo.version via expo-constants (e.g. in Expo Go).
 *  - versionMajor: 32 — the integer used for update checks.
 *  - buildNumber: Android versionCode / iOS build number. With
 *    eas.json `appVersionSource: "remote"` + autoIncrement this is managed
 *    by EAS, so it is reported but not used for comparisons.
 */
export function getAppVersion() {
  const versionName =
    Application.nativeApplicationVersion || Constants.expoConfig?.version || "";
  const versionMajor = parseInt(String(versionName).split(".")[0], 10);
  const buildRaw =
    Application.nativeBuildVersion ||
    (Platform.OS === "android"
      ? Constants.expoConfig?.android?.versionCode
      : Constants.expoConfig?.ios?.buildNumber);
  const buildNumber = buildRaw !== undefined && buildRaw !== null ? Number(buildRaw) : NaN;
  return {
    versionName: String(versionName),
    versionMajor: Number.isFinite(versionMajor) ? versionMajor : null,
    buildNumber: Number.isFinite(buildNumber) ? buildNumber : null,
  };
}
const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("@expo/config-plugins");

/**
 * expo-callkit-telecom turns WebRTC's *manual audio* mode on the moment the
 * iOS app launches (AudioManager.init). In that mode WebRTC only starts the
 * microphone/speaker when CallKit activates the audio session for a call —
 * so any call that does not go through CallKit connects and stays silent.
 *
 * This app only uses CallKit when the server can send VoIP pushes; every
 * other call is plain WebRTC and needs the default, automatic audio. This
 * plugin removes that one launch-time line at prebuild, leaving WebRTC in
 * automatic mode (which also works for CallKit calls).
 *
 * Takes effect on the next native iOS build. Safe to run repeatedly.
 */
const TARGET = "setRTCAudioSessionConfiguration(hasVideo: false)";
const MARK = "// [kokohor] manual audio disabled at launch";

module.exports = function withWebrtcAutoAudio(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const file = path.join(
        cfg.modRequest.projectRoot,
        "node_modules/expo-callkit-telecom/ios/Managers/AudioManager.swift"
      );
      try {
        const src = fs.readFileSync(file, "utf8");
        if (src.includes(MARK)) return cfg;
        const re = /(private init\(\) \{[\s\S]*?)^(\s*)setRTCAudioSessionConfiguration\(hasVideo: false\)\s*$/m;
        if (!re.test(src)) {
          console.warn(
            "[withWebrtcAutoAudio] expo-callkit-telecom changed; could not find `" +
              TARGET +
              "` in AudioManager.init. iOS calls may be silent — check this plugin."
          );
          return cfg;
        }
        fs.writeFileSync(file, src.replace(re, `$1$2${MARK}`));
      } catch (err) {
        console.warn("[withWebrtcAutoAudio] skipped:", err.message);
      }
      return cfg;
    },
  ]);
};

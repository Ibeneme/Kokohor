const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

module.exports = function withFirebaseNoSpm(config) {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      const podfilePath = path.join(
        config.modRequest.projectRoot,
        "ios",
        "Podfile"
      );

      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, "utf-8");

        if (!podfileContent.includes("$RNFirebaseDisableSPM = true")) {
          podfileContent = `$RNFirebaseDisableSPM = true\n${podfileContent}`;
          fs.writeFileSync(podfilePath, podfileContent, "utf-8");
        }
      }

      return config;
    },
  ]);
};
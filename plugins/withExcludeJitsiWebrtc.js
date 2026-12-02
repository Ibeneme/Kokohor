const { withProjectBuildGradle } = require("@expo/config-plugins");

module.exports = function withExcludeJitsiWebrtc(config) {
  return withProjectBuildGradle(config, (config) => {
    if (config.modResults.language === "groovy") {
      // Prevent duplicate appends on re-runs
      if (
        !config.modResults.contents.includes(
          "exclude group: 'org.jitsi', module: 'webrtc'",
        )
      ) {
        config.modResults.contents += `
allprojects {
    configurations.all {
        resolutionStrategy {
            exclude group: 'org.jitsi', module: 'webrtc'
        }
    }
}
`;
      }
    }
    return config;
  });
};

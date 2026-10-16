const { withProjectBuildGradle } = require("@expo/config-plugins");

module.exports = function withExcludeJitsiWebrtc(config) {
  return withProjectBuildGradle(config, (config) => {
    if (config.modResults.language === "groovy") {
      config.modResults.contents += `
        allprojects {
          configurations.all {
            exclude group: 'org.jitsi', module: 'webrtc'
          }
        }
      `;
    }
    return config;
  });
};

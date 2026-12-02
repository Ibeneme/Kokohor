// app.config.js
const { withProjectBuildGradle } = require("@expo/config-plugins");

const withWebRtcConflictResolution = (config) => {
  return withProjectBuildGradle(config, (config) => {
    if (config.modResults.language === "groovy") {
      config.modResults.contents += `
        allprojects {
          configurations.all {
            resolutionStrategy {
              // Exclude org.jitsi:webrtc in favor of io.github.webrtc-sdk
              exclude group: 'org.jitsi', module: 'webrtc'
            }
          }
        }
      `;
    }
    return config;
  });
};

module.exports = ({ config }) => {
  return withWebRtcConflictResolution(config);
};

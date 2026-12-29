const fs = require("fs");
const path = require("path");

/**
 * Everything comes from app.json; this file only resolves the Firebase
 * client config files, which are gitignored:
 *
 *  1. EAS file environment variables GOOGLE_SERVICES_JSON /
 *     GOOGLE_SERVICE_INFO_PLIST (`eas env:create --type file ...`), if set;
 *  2. otherwise the file in the project folder (uploaded to EAS through
 *     .easignore, and used for local builds).
 *
 * A path that doesn't exist is never passed on, so a missing file shows a
 * clear warning instead of a cryptic prebuild crash.
 */
const pick = (label, envPath, fallback) => {
  for (const p of [envPath, fallback]) {
    if (p && fs.existsSync(path.resolve(__dirname, p))) return p;
  }
  if (process.env.EAS_BUILD || process.env.CI) {
    console.warn(
      `[app.config] ${label} not found. Push notifications need it: add it to the project folder or create the EAS file variable.`
    );
  }
  return undefined;
};

module.exports = ({ config }) => {
  const android = { ...config.android };
  const ios = { ...config.ios };

  const gsJson = pick("google-services.json", process.env.GOOGLE_SERVICES_JSON, config.android?.googleServicesFile);
  if (gsJson) android.googleServicesFile = gsJson;
  else delete android.googleServicesFile;

  const gsPlist = pick(
    "GoogleService-Info.plist",
    process.env.GOOGLE_SERVICE_INFO_PLIST,
    config.ios?.googleServicesFile
  );
  if (gsPlist) ios.googleServicesFile = gsPlist;
  else delete ios.googleServicesFile;

  // The web version lives under /app on the website (scripts/build-web.sh).
  const experiments = process.env.WEB_BASE_URL
    ? { ...config.experiments, baseUrl: process.env.WEB_BASE_URL }
    : config.experiments;

  return { ...config, android, ios, experiments };
};

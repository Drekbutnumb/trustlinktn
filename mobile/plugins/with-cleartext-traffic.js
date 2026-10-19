const { AndroidConfig, createRunOncePlugin, withAndroidManifest } = require("expo/config-plugins");

const ATTRIBUTE = "android:usesCleartextTraffic";

function cleartextWanted(env) {
  const value = String((env || {}).TRUSTLINK_CLEARTEXT || "")
    .trim()
    .toLowerCase();
  return value !== "0" && value !== "false";
}

function allowCleartextTraffic(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  application.$ = application.$ || {};
  application.$[ATTRIBUTE] = "true";
  return androidManifest;
}

function withCleartextTraffic(config) {
  if (!cleartextWanted(process.env)) return config;
  return withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = allowCleartextTraffic(modConfig.modResults);
    return modConfig;
  });
}

module.exports = createRunOncePlugin(
  withCleartextTraffic,
  "trustlinktn-cleartext-traffic",
  "1.0.0",
);
module.exports.allowCleartextTraffic = allowCleartextTraffic;
module.exports.cleartextWanted = cleartextWanted;

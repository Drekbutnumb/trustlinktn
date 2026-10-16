// Lets the Android app call the demo PC over plain http:// (API :8000, website :3000, storage :8333):
// the PC on the local network has no HTTPS. Android release builds (the "preview" APK for the jury)
// block cleartext HTTP by default; development builds already allow it (debug manifest).
//
// On by default. TRUSTLINK_CLEARTEXT=0 (the "production" profile of eas.json) leaves the manifest as
// Expo makes it, for a build that only talks to an https:// server.
//
// Referenced from app.json ("./plugins/with-cleartext-traffic.js"); no package, it uses the config
// plugin helpers that ship with expo. Check without building: `npx expo config --type introspect`
// (android.manifest -> application -> android:usesCleartextTraffic).
const { AndroidConfig, createRunOncePlugin, withAndroidManifest } = require("expo/config-plugins");

const ATTRIBUTE = "android:usesCleartextTraffic";

/** True unless the build says TRUSTLINK_CLEARTEXT=0 (or "false"). */
function cleartextWanted(env) {
  const value = String((env || {}).TRUSTLINK_CLEARTEXT || "").trim().toLowerCase();
  return value !== "0" && value !== "false";
}

/** Sets android:usesCleartextTraffic="true" on the main <application> (the manifest is changed in place). */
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

module.exports = createRunOncePlugin(withCleartextTraffic, "trustlinktn-cleartext-traffic", "1.0.0");
module.exports.allowCleartextTraffic = allowCleartextTraffic;
module.exports.cleartextWanted = cleartextWanted;

const { withInfoPlist } = require("expo/config-plugins");

/**
 * expo-task-manager always adds the "fetch" background mode. The app only records GPS and
 * Bluetooth in the background, and App Review rejects modes an app does not use.
 * Listed first in app.json, because the first plugin's Info.plist change runs last.
 */
module.exports = (config) =>
  withInfoPlist(config, (c) => {
    c.modResults.UIBackgroundModes = (c.modResults.UIBackgroundModes ?? []).filter((mode) => mode !== "fetch");
    return c;
  });

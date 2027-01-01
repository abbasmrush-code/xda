/**
 * Central app version settings used by the version.json update checker.
 * Keep this in sync with the root `version.json` file on each release.
 */
export const currentVersion = '1.0.0';
export const currentVersionCode = 1;

export const APP_CONFIG = {
  appName: 'كلمات',
  currentVersion,
  currentVersionCode,
  versionFileUrl: '/version.json',
} as const;

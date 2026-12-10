/**
 * Chennai on/off (admin "City Settings", 10 Dec 2026 — same as Rent Pondy).
 *
 * In-memory copy of platformsettings.chennaiEnabled, kept fresh by
 * PlatformConfig/PlatformConfigRouter.js (on start, every minute, and at once
 * when an admin saves). baseFilter() reads it: while Chennai is OFF there is no
 * city split at all, so every list shows everything as one city whatever base
 * an old app / website copy still sends.
 *
 * Defaults to ON (the behaviour before this switch existed) until the setting
 * has been read.
 */
let chennaiEnabled = true;

module.exports = {
  isChennaiEnabled: () => chennaiEnabled,
  setChennaiEnabled: (v) => { chennaiEnabled = v !== false; },
};

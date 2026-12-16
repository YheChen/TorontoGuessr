/**
 * The switch for starting games. While it is true:
 *
 * - every Play button is disabled rather than linked,
 * - /game and /lobby render PlayPausedScreen instead of mounting the game, so
 *   nothing loads Google Maps or Street View and no game is started, whichever
 *   link a visitor arrived by,
 * - the home page says why.
 *
 * Play was paused from November to December 2026 while the Google Cloud
 * billing behind Street View was sorted out. The daily game cap in
 * backend/src/play-limit.ts now keeps Street View inside its free tier, so set
 * this to true only to stop play entirely. Nothing else needs to change.
 *
 * Typed as boolean so the code behind each branch still typechecks while the
 * value sits on one side.
 */
export const PLAY_PAUSED: boolean = false;

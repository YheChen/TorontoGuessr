/**
 * Advertising settings, in one place.
 *
 * ADS_ENABLED is the switch. While it is false nothing from Google's ad network
 * loads and nobody is asked about ad cookies. While it is true a visitor is
 * asked once, and the ad code still only loads if they allow it.
 *
 * Typed as boolean so the code behind each branch typechecks either way.
 */
export const ADS_ENABLED: boolean = true;

/** The AdSense publisher ID. Public by design; also goes in public/ads.txt. */
export const ADSENSE_CLIENT = "ca-pub-1882742970007273";

/**
 * AdSense ad unit IDs, from Ads > By ad unit in AdSense. A null slot renders
 * nothing, so these stay null until the unit exists.
 */
export const AD_SLOTS: Record<"content", string | null> = {
  /** Below the main content of About, Leaderboard and Stats. */
  content: null,
};

/**
 * The only pages that may show ads.
 *
 * An allowlist, so a new page is ad free until someone decides otherwise. The
 * game and lobbies must stay off it: ads may never cover or crowd Street View,
 * the map or the buttons used to play. Account, sign-in and legal pages stay
 * off it because AdSense does not allow ads on pages without content.
 */
const AD_PATHS = new Set(["/", "/about", "/leaderboard", "/stats"]);

export function adsAllowedOn(pathname: string): boolean {
  return ADS_ENABLED && AD_PATHS.has(pathname.replace(/\/+$/, "") || "/");
}

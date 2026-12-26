import { ADSENSE_CLIENT } from "@/lib/ads";
import type { AdConsent } from "@/lib/ad-consent";

/**
 * Loading and unloading Google's ad code.
 *
 * Not loading the script is the real gate. The Consent Mode v2 signals are sent
 * as well so that any Google tag added later (Google Ads conversions, say)
 * starts from "denied" and follows the same answer.
 */

const SCRIPT_ID = "adsense-script";

/** First-party cookies Google's ad code sets on this domain. */
const AD_COOKIES = ["__gads", "__gpi", "__eoi", "_gcl_au", "FCCDCF", "FCNEC"];

type GoogleWindow = Window & {
  dataLayer?: unknown[];
  adsbygoogle?: unknown[];
};

function consentSignal(command: "default" | "update", answer: AdConsent): void {
  const win = window as GoogleWindow;
  win.dataLayer ??= [];
  // Google's tags only recognise an `arguments` object here, not an array.
  function gtag(..._args: unknown[]) {
    win.dataLayer!.push(arguments);
  }
  gtag("consent", command, {
    ad_storage: answer,
    ad_user_data: answer,
    ad_personalization: answer,
    analytics_storage: "denied",
  });
}

export function isAdSenseLoaded(): boolean {
  return document.getElementById(SCRIPT_ID) !== null;
}

/** Load the ad code. Only call once the visitor has allowed it. */
export function loadAdSense(): void {
  if (isAdSenseLoaded()) return;
  consentSignal("default", "denied");
  consentSignal("update", "granted");
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
  document.head.appendChild(script);
}

/**
 * Undo an earlier yes: withdraw the signals and expire the ad cookies.
 *
 * A script cannot be unloaded, so the caller reloads the page when this
 * returns true.
 */
export function withdrawAdSense(): boolean {
  const wasLoaded = isAdSenseLoaded();
  if (wasLoaded) consentSignal("update", "denied");
  const bareHost = window.location.hostname.replace(/^www\./, "");
  for (const name of AD_COOKIES) {
    for (const domain of ["", `; domain=.${bareHost}`]) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
    }
  }
  return wasLoaded;
}

/** Ask the ad code to fill the newest empty slot on the page. */
export function requestAd(): void {
  const win = window as GoogleWindow;
  (win.adsbygoogle ??= []).push({});
}

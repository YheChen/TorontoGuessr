"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  useAdConsent,
  writeAdConsent,
  type AdConsent as Answer,
} from "@/lib/ad-consent";
import { ADS_ENABLED, adsAllowedOn } from "@/lib/ads";
import { isAdSenseLoaded, loadAdSense, withdrawAdSense } from "@/lib/adsense";

function answerAds(answer: Answer) {
  writeAdConsent(answer);
  // The ad code cannot be unloaded, so a changed mind needs a fresh page.
  if (answer === "denied" && withdrawAdSense()) window.location.reload();
}

/**
 * Loads the ad code once it is allowed, and asks about it before then.
 *
 * Both only happen on pages that may show ads (lib/ads.ts), so the question
 * never covers a game either. It sits at the end of the page and sticks to the
 * bottom edge, rather than covering the page behind a dialog.
 */
export function AdConsent() {
  const pathname = usePathname();
  const consent = useAdConsent();
  const allowedHere = adsAllowedOn(pathname);

  useEffect(() => {
    if (allowedHere && consent === "granted") loadAdSense();
  }, [allowedHere, consent]);

  // Google's Auto ads keep running across client-side navigation. Following a
  // link from a page with ads to one without therefore loads that page fresh,
  // which leaves the ad code behind and keeps it away from Street View.
  useEffect(() => {
    if (!ADS_ENABLED) return;
    const onClick = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !isAdSenseLoaded()
      ) {
        return;
      }
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") {
        return;
      }
      if (
        link.origin === window.location.origin &&
        !adsAllowedOn(link.pathname)
      ) {
        event.preventDefault();
        window.location.assign(link.href);
      }
    };
    // Capture, so this runs before Next's own link handler, which stands down
    // when the event is already handled.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  if (!allowedHere || consent !== "unanswered") return null;

  return (
    <section
      aria-label="Ad cookies"
      className="sticky bottom-0 z-40 border-t bg-card shadow-elevated"
    >
      <div className="container flex flex-col gap-3 py-4 text-sm md:flex-row md:items-center md:justify-between md:gap-8">
        <p className="max-w-3xl text-pretty leading-relaxed">
          Ads help pay for the maps. May Google and its partners use cookies
          here to show and measure ads, which may be personalized? The game
          works the same either way.{" "}
          <Link
            href="/privacy#advertising"
            className="font-medium underline underline-offset-4"
          >
            How ads use your data
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          {/* Same style on both: neither answer is nudged. */}
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => answerAds("denied")}
          >
            No thanks
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => answerAds("granted")}
          >
            Allow ads
          </Button>
        </div>
      </div>
    </section>
  );
}

/** The same choice, always available on the privacy page. */
export function AdChoices() {
  const consent = useAdConsent();
  if (!ADS_ENABLED) return null;

  const status = {
    granted: "You have allowed ad cookies in this browser.",
    denied: "Ad cookies are off in this browser, so no ad code loads.",
    unanswered: "You haven’t chosen yet, so no ad code loads.",
    unknown: "Checking your choice…",
  }[consent];

  return (
    <div className="rounded-lg border bg-card p-5">
      <p role="status" className="font-medium text-foreground">
        {status}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={consent === "unknown" || consent === "denied"}
          onClick={() => answerAds("denied")}
        >
          Turn ads off
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={consent === "unknown" || consent === "granted"}
          onClick={() => answerAds("granted")}
        >
          Allow ads
        </Button>
      </div>
    </div>
  );
}

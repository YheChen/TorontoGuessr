"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAdConsent } from "@/lib/ad-consent";
import { ADSENSE_CLIENT, AD_SLOTS, adsAllowedOn } from "@/lib/ads";
import { requestAd } from "@/lib/adsense";
import { cn } from "@/lib/utils";

/**
 * One labelled ad, in the normal flow of a content page.
 *
 * Renders nothing without an ad unit ID, without permission, or on a page that
 * may not show ads (lib/ads.ts), which includes every page with Street View.
 */
export function AdSlot({
  slot,
  className,
}: {
  slot: keyof typeof AD_SLOTS;
  className?: string;
}) {
  const allowedHere = adsAllowedOn(usePathname());
  const consent = useAdConsent();
  const unit = AD_SLOTS[slot];
  const show = allowedHere && consent === "granted" && unit !== null;
  const requested = useRef(false);

  useEffect(() => {
    if (!show || requested.current) return;
    requested.current = true;
    requestAd();
  }, [show]);

  if (!show) return null;

  return (
    <aside aria-label="Advertisement" className={cn("border-y py-6", className)}>
      <p className="mb-2 text-center text-xs text-muted-foreground">
        Advertisement
      </p>
      <ins
        className="adsbygoogle block min-h-[100px]"
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={unit}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}

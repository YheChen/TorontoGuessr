"use client";

import { SpeedInsights as VercelSpeedInsights } from "@vercel/speed-insights/next";

/**
 * Speed Insights, without anything after the path.
 *
 * A sign-in link lands on /auth/callback with the session tokens in the URL
 * hash, and the measurement script reports the full address.
 */
export function SpeedInsights() {
  return (
    <VercelSpeedInsights
      beforeSend={(event) => ({ ...event, url: event.url.replace(/[?#].*$/, "") })}
    />
  );
}

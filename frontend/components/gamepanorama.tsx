"use client";

import { useEffect, useRef, useState } from "react";
import { useJsApiLoader } from "@react-google-maps/api";
import { Spinner } from "@/components/site/spinner";

interface Props {
  panoId: string;
  heading: number;
  pitch?: number;
  zoom?: number;
}

export default function GamePanorama({
  panoId,
  heading,
  pitch = 0,
  zoom = 1,
}: Props) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const panoramaRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const currentPanoRef = useRef<string | null>(null);
  const fallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Hide the overlay when imagery reports in; the fallback guarantees it
  // never sticks if the event is missed.
  const armLoadingFallback = () => {
    if (fallbackRef.current) {
      clearTimeout(fallbackRef.current);
    }
    fallbackRef.current = setTimeout(() => setLoaded(true), 1200);
  };

  // Create the panorama once per mount; later rounds reuse the instance via
  // setPano. That is a billing rule, not just a speed-up: Google charges for
  // every StreetViewPanorama constructed, not for each location it shows, so
  // the pages keep this component mounted for a whole game (hidden between
  // rounds) and one game costs one panorama. The initial pov props are read
  // from the closure on purpose.
  useEffect(() => {
    if (!isLoaded || !containerRef.current) {
      return;
    }

    const node = containerRef.current;
    const panorama = new google.maps.StreetViewPanorama(node, {
      pano: panoId,
      pov: { heading, pitch },
      zoom,
      disableDefaultUI: true,
      showRoadLabels: false,
      // Don't rotate the view with the phone's gyroscope on mobile.
      motionTracking: false,
      motionTrackingControl: false,
    });
    panoramaRef.current = panorama;
    currentPanoRef.current = panoId;
    const listener = panorama.addListener("pano_changed", () =>
      setLoaded(true),
    );
    armLoadingFallback();

    // The viewer is hidden between rounds and its box changes size when it
    // comes back (the results layout is a different shape). Unlike a map,
    // Street View is not documented to notice a container resize on its own:
    // Google's reference says to fire `resize` on the panorama when its div
    // changes size. Without it, a reused viewer can come back drawn at its old
    // size, or blank.
    let frame = 0;
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() =>
              google.maps.event.trigger(panorama, "resize"),
            );
          });
    observer?.observe(node);

    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      listener.remove();
      if (fallbackRef.current) {
        clearTimeout(fallbackRef.current);
      }
      panoramaRef.current = null;
      currentPanoRef.current = null;
      node.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded]);

  // Round changes: retarget the existing instance.
  useEffect(() => {
    const panorama = panoramaRef.current;
    if (!panorama) {
      return;
    }

    if (currentPanoRef.current !== panoId) {
      currentPanoRef.current = panoId;
      setLoaded(false);
      armLoadingFallback();
      panorama.setPano(panoId);
    }
    panorama.setPov({ heading, pitch });
    panorama.setZoom(zoom);
  }, [panoId, heading, pitch, zoom]);

  return (
    <div
      data-testid="game-panorama"
      data-loaded={loaded ? "true" : "false"}
      role="region"
      aria-label="Street View"
      // Square at the bottom: Google writes its logo, copyright and links along
      // that edge, and a rounded corner would clip them.
      className="relative h-full min-h-[320px] w-full overflow-hidden rounded-t-2xl bg-black ring-1 ring-border/60"
    >
      {(!isLoaded || !loaded) && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/70 text-white backdrop-blur-xs"
        >
          <span aria-hidden="true">
            <Spinner size={32} />
          </span>
          <p className="text-sm font-medium text-white/80">
            {isLoaded ? "Loading Street View…" : "Loading Google Maps…"}
          </p>
        </div>
      )}
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

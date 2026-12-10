import { vi } from "vitest";

/** One StreetViewPanorama the code under test constructed. */
export interface FakePanorama {
  node: HTMLElement;
  options: google.maps.StreetViewPanoramaOptions;
  setPano: ReturnType<typeof vi.fn>;
  setPov: ReturnType<typeof vi.fn>;
  setZoom: ReturnType<typeof vi.fn>;
}

/**
 * Stands in for the parts of google.maps that GamePanorama touches, and keeps
 * every panorama constructed.
 *
 * That list is the point. Google bills each StreetViewPanorama the page builds,
 * not each location it shows, so the number of entries here is the number of
 * billed panoramas, and the daily game limit assumes it is one per game.
 */
export function installFakeGoogleMaps(): {
  panoramas: FakePanorama[];
  trigger: ReturnType<typeof vi.fn>;
} {
  const panoramas: FakePanorama[] = [];
  const trigger = vi.fn();

  class StreetViewPanorama implements FakePanorama {
    node: HTMLElement;
    options: google.maps.StreetViewPanoramaOptions;
    setPano = vi.fn();
    setPov = vi.fn();
    setZoom = vi.fn();

    constructor(
      node: HTMLElement,
      options: google.maps.StreetViewPanoramaOptions,
    ) {
      this.node = node;
      this.options = options;
      panoramas.push(this);
    }

    addListener() {
      return { remove: () => undefined };
    }
  }

  vi.stubGlobal("google", {
    maps: { StreetViewPanorama, event: { trigger } },
  });
  return { panoramas, trigger };
}

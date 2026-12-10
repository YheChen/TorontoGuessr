// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import GamePanorama from "@/components/gamepanorama";
import { installFakeGoogleMaps, type FakePanorama } from "./fake-google-maps";

vi.mock("@react-google-maps/api", () => ({
  useJsApiLoader: () => ({ isLoaded: true }),
}));

let panoramas: FakePanorama[];
let trigger: ReturnType<typeof vi.fn>;
let resizeCallbacks: Array<() => void>;
let disconnects: number;

beforeEach(() => {
  ({ panoramas, trigger } = installFakeGoogleMaps());
  resizeCallbacks = [];
  disconnects = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        disconnects += 1;
      }
    },
  );
  // Run the deferred resize straight away.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GamePanorama", () => {
  it("builds one panorama and retargets it for later rounds", () => {
    const { rerender } = render(<GamePanorama panoId="pano-1" heading={10} />);
    expect(panoramas).toHaveLength(1);
    expect(panoramas[0]!.options.pano).toBe("pano-1");

    rerender(
      <GamePanorama panoId="pano-2" heading={90} pitch={5} zoom={2} />,
    );
    rerender(<GamePanorama panoId="pano-3" heading={180} />);

    // Still one: a new location is setPano on the same viewer, which Google
    // does not bill again.
    expect(panoramas).toHaveLength(1);
    expect(panoramas[0]!.setPano.mock.calls).toEqual([["pano-2"], ["pano-3"]]);
    expect(panoramas[0]!.setPov).toHaveBeenLastCalledWith({
      heading: 180,
      pitch: 0,
    });
  });

  it("does not reload the same location when only the view changes", () => {
    const { rerender } = render(<GamePanorama panoId="pano-1" heading={10} />);
    rerender(<GamePanorama panoId="pano-1" heading={45} />);
    expect(panoramas[0]!.setPano).not.toHaveBeenCalled();
    expect(panoramas[0]!.setPov).toHaveBeenLastCalledWith({
      heading: 45,
      pitch: 0,
    });
  });

  it("tells Street View when its box changes size", () => {
    render(<GamePanorama panoId="pano-1" heading={0} />);
    expect(resizeCallbacks).toHaveLength(1);

    act(() => resizeCallbacks[0]!());
    expect(trigger).toHaveBeenCalledWith(panoramas[0], "resize");
  });

  it("stops watching its box when it unmounts", () => {
    const { unmount } = render(<GamePanorama panoId="pano-1" heading={0} />);
    unmount();
    expect(disconnects).toBe(1);
  });
});

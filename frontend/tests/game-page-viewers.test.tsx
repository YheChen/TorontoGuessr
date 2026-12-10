// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { installFakeGoogleMaps, type FakePanorama } from "./fake-google-maps";
import { ApiError } from "@/lib/api-error";
import { PLAY_LIMIT_CODE } from "@/lib/play-limit";
import type {
  GuessResponse,
  NextRoundResponse,
  RoundPayload,
  StartGameResponse,
} from "@/lib/types";

/**
 * How many Google objects one single-player game builds.
 *
 * Google bills every StreetViewPanorama and every map the page constructs, and
 * the backend's daily game limit (155 a day, to stay inside 5,000 free
 * panoramas a month) is only correct if a game builds one of each. These play a
 * whole game against the real page and count.
 */

const api = vi.hoisted(() => ({
  startGame: vi.fn(),
  submitGuess: vi.fn(),
  fetchNextRound: vi.fn(),
  saveScoreUsername: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

// Counts mounts: each mount of the real GameMap is a new google.maps.Map.
const maps = vi.hoisted(() => ({ mounts: 0 }));
vi.mock("@/components/game-map", async () => {
  const { useEffect } = await import("react");
  function GameMap({
    onMapClick,
  }: {
    onMapClick?: (lat: number, lng: number) => void;
  }) {
    useEffect(() => {
      maps.mounts += 1;
    }, []);
    return (
      <button type="button" onClick={() => onMapClick?.(43.65, -79.38)}>
        fake map
      </button>
    );
  }
  return { GameMap };
});

vi.mock("@react-google-maps/api", () => ({
  useJsApiLoader: () => ({ isLoaded: true }),
}));
// Timers and account plumbing that a game does not need here.
vi.mock("@/components/round-countdown", () => ({ RoundCountdown: () => null }));
vi.mock("@/lib/auth-client", () => ({ getSession: async () => null }));
vi.mock("@/components/save-progress", () => ({ SaveProgress: () => null }));
vi.mock("@/components/share-results", () => ({ ShareResults: () => null }));
vi.mock("@/components/challenge-friend", () => ({
  ChallengeFriend: () => null,
}));
vi.mock("@/components/streak-badge", () => ({ StreakBadge: () => null }));

import Game from "@/app/game/page";

const round = (n: number): RoundPayload => ({
  panoId: `pano-${n}`,
  heading: n * 10,
  pitch: 0,
  zoom: 1,
});

const nextRound = (n: number): NextRoundResponse => ({
  currentRound: n,
  totalRounds: 5,
  round: round(n),
  timeLimit: 60,
});

const started: StartGameResponse = {
  sessionId: "session-1",
  playToken: "token-1",
  username: "Guest 0001",
  mode: "classic",
  challengeDate: null,
  challengeCode: null,
  currentRound: 1,
  totalRounds: 5,
  round: round(1),
  timeLimit: 60,
};

function guessed(n: number, { carryNext = true } = {}): GuessResponse {
  const isLast = n === 5;
  return {
    roundNumber: n,
    score: 3000,
    distance: 1.2,
    guessLocation: { lat: 43.65, lng: -79.38 },
    actualLocation: { lat: 43.66, lng: -79.39 },
    totalScore: 3000 * n,
    gameFinished: isLast,
    isLastRound: isLast,
    guessRejectedLate: false,
    nextRound: isLast || !carryNext ? null : nextRound(n + 1),
  };
}

/** The element whose classes hide the panorama during results. */
const panoramaSlot = () => screen.getByTestId("game-panorama").parentElement!;

let panoramas: FakePanorama[];

beforeEach(() => {
  ({ panoramas } = installFakeGoogleMaps());
  maps.mounts = 0;
  for (const mock of Object.values(api)) mock.mockReset();
  api.fetchNextRound.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a single-player game", () => {
  it("builds one panorama and one map from the first round to the summary", async () => {
    api.startGame.mockResolvedValue(started);
    const user = userEvent.setup();
    render(<Game />);
    await screen.findByTestId("game-panorama");

    for (let n = 1; n <= 5; n += 1) {
      api.submitGuess.mockResolvedValueOnce(guessed(n));
      await user.click(screen.getByRole("button", { name: "fake map" }));
      await user.click(screen.getByTestId("submit-guess"));

      const next = await screen.findByRole("button", {
        name: n === 5 ? /see final results/i : /next round/i,
      });
      // Hidden and inert behind the results, but still mounted, and already
      // turned to the next round so it opens on loaded imagery.
      expect(panoramaSlot().hasAttribute("inert")).toBe(true);
      if (n < 5) {
        expect(panoramas[0]!.setPano).toHaveBeenLastCalledWith(`pano-${n + 1}`);
      }

      await user.click(next);
      if (n < 5) {
        await waitFor(() =>
          expect(panoramaSlot().hasAttribute("inert")).toBe(false),
        );
      }
    }

    await screen.findByText(/final score/i);
    expect(panoramas).toHaveLength(1);
    expect(maps.mounts).toBe(1);
    // Each later round loaded exactly once, behind the previous result.
    expect(panoramas[0]!.setPano.mock.calls).toEqual([
      ["pano-2"],
      ["pano-3"],
      ["pano-4"],
      ["pano-5"],
    ]);
  });

  it("keeps the same panorama and map when the next round has to be fetched", async () => {
    api.startGame.mockResolvedValue(started);
    api.submitGuess.mockResolvedValueOnce(guessed(1, { carryNext: false }));
    api.fetchNextRound.mockResolvedValueOnce(nextRound(2));
    const user = userEvent.setup();
    render(<Game />);
    await screen.findByTestId("game-panorama");

    await user.click(screen.getByRole("button", { name: "fake map" }));
    await user.click(screen.getByTestId("submit-guess"));
    await user.click(await screen.findByRole("button", { name: /next round/i }));

    await waitFor(() =>
      expect(panoramas[0]!.setPano).toHaveBeenCalledWith("pano-2"),
    );
    expect(panoramaSlot().hasAttribute("inert")).toBe(false);
    expect(panoramas).toHaveLength(1);
    expect(maps.mounts).toBe(1);
  });

  it("explains the daily limit instead of failing when today's games are used up", async () => {
    api.startGame.mockRejectedValue(
      new ApiError("That's all the games for today.", {
        status: 429,
        code: PLAY_LIMIT_CODE,
        resetsAt: "2026-12-10T08:00:00.000Z",
      }),
    );
    render(<Game />);

    const limit = await screen.findByTestId("play-limit");
    expect(limit.textContent?.replace(/\s/g, " ")).toContain(
      "New games open at 3 a.m. Toronto time.",
    );
    expect(screen.queryByText(/try again/i)).toBeNull();
    expect(panoramas).toHaveLength(0);
  });

  it("still shows the error card for other refusals", async () => {
    // The per-address rate limit is also a 429, but it is not the daily limit.
    api.startGame.mockRejectedValue(
      new ApiError("Too many new games from this address.", { status: 429 }),
    );
    render(<Game />);

    await screen.findByText("Too many new games from this address.");
    expect(screen.queryByTestId("play-limit")).toBeNull();
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { installFakeGoogleMaps, type FakePanorama } from "./fake-google-maps";
import type { LobbyState, RoundPayload } from "@/lib/types";

/**
 * How many Google objects a lobby game builds per player.
 *
 * The lobby used to swap its panorama out for a reveal map and back each round,
 * and mount a fresh guess map every round: a panorama and two maps per player
 * per round. The daily game limit counts one game per player and assumes one
 * panorama and one map each, so this plays guess, reveal, next round and counts.
 */

const api = vi.hoisted(() => ({
  fetchLobbyState: vi.fn(),
  joinLobby: vi.fn(),
  startLobby: vi.fn(),
  submitLobbyGuess: vi.fn(),
  advanceLobby: vi.fn(),
  rematchLobby: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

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
vi.mock("@/lib/lobby-realtime", () => ({ subscribeToLobby: () => null }));
vi.mock("@/components/lobby-scoreboard", () => ({ LobbyScoreboard: () => null }));
vi.mock("@/lib/lobby-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/lobby-client")>()),
  readLobbyToken: () => "player-token",
}));

import { LobbyRoom } from "@/app/lobby/[code]/lobby-room";

const round = (n: number): RoundPayload => ({
  panoId: `pano-${n}`,
  heading: n * 10,
  pitch: 0,
  zoom: 1,
});

function lobbyState(
  currentRound: number,
  { revealed = false }: { revealed?: boolean } = {},
): LobbyState {
  const now = Date.now();
  return {
    joinCode: "ABCD",
    status: "in_progress",
    hostPlayerId: "p1",
    currentRound,
    totalRounds: 5,
    roundRevealed: revealed,
    timeLimit: 60,
    roundDeadlineAt: new Date(now + 60_000).toISOString(),
    revealDeadlineAt: revealed ? new Date(now + 15_000).toISOString() : null,
    serverTime: new Date(now).toISOString(),
    round: round(currentRound),
    actualLocation: revealed ? { lat: 43.66, lng: -79.39 } : null,
    you: { playerId: "p1", isHost: true, hasGuessed: revealed },
    players: [
      {
        playerId: "p1",
        displayName: "Host",
        totalScore: revealed ? 3000 : 0,
        isConnected: true,
        hasGuessed: revealed,
        ...(revealed
          ? {
              roundScore: 3000,
              roundDistance: 1.2,
              guessLocation: { lat: 43.65, lng: -79.38 },
            }
          : {}),
      },
    ],
  };
}

/** The element whose classes hide the panorama during the reveal. */
const panoramaSlot = () => screen.getByTestId("game-panorama").parentElement!;

let panoramas: FakePanorama[];
// What the server currently says, so a background poll can never rewind the
// game to an earlier state mid-test.
let current: LobbyState;

beforeEach(() => {
  ({ panoramas } = installFakeGoogleMaps());
  maps.mounts = 0;
  for (const mock of Object.values(api)) mock.mockReset();
  api.fetchLobbyState.mockImplementation(async () => current);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a lobby game", () => {
  it("keeps one panorama and one map through guess, reveal and the next round", async () => {
    current = lobbyState(1);
    api.submitLobbyGuess.mockImplementation(async () => {
      current = lobbyState(1, { revealed: true });
      return current;
    });
    api.advanceLobby.mockImplementation(async () => {
      current = lobbyState(2);
      return current;
    });

    const user = userEvent.setup();
    render(<LobbyRoom joinCode="ABCD" />);
    await screen.findByTestId("game-panorama");
    expect(panoramaSlot().hasAttribute("inert")).toBe(false);

    await user.click(screen.getByRole("button", { name: "fake map" }));
    await user.click(screen.getByRole("button", { name: /submit guess/i }));

    // Reveal: the panorama is hidden and inert but still mounted, and the same
    // map now shows everyone's pins.
    const next = await screen.findByRole("button", { name: /next round/i });
    expect(panoramaSlot().hasAttribute("inert")).toBe(true);

    await user.click(next);
    await waitFor(() =>
      expect(panoramas[0]?.setPano).toHaveBeenCalledWith("pano-2"),
    );
    expect(panoramaSlot().hasAttribute("inert")).toBe(false);

    expect(panoramas).toHaveLength(1);
    expect(maps.mounts).toBe(1);
  });
});

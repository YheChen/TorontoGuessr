import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const supabase = vi.hoisted(() => ({
  callRpc: vi.fn(),
  countRows: vi.fn(),
  insertRow: vi.fn(),
  selectRows: vi.fn(),
  selectSingleRow: vi.fn(),
  updateSingleRow: vi.fn(),
}));
vi.mock("../src/supabase.js", () => supabase);
const syncStreak = vi.hoisted(() => vi.fn());
vi.mock("../src/profile-store.js", () => ({ syncStreak }));

import {
  createGameSession,
  getLeaderboard,
  resetGameStoreSchemaState,
  resetLeaderboardState,
  submitGuess,
} from "../src/game-store.js";
import { resetLeaderboardHoldState } from "../src/leaderboard-holds.js";
import { createPlayToken, hashPlayToken } from "../src/play-token.js";
import type { GameRound } from "../src/types.js";

const USER_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

function rpcRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    username: "Tester42",
    total_score: 25000,
    rounds_played: 5,
    completed_at: "2026-12-15T18:00:00+00:00",
    user_id: null,
    ...overrides,
  };
}

beforeEach(() => {
  for (const mock of Object.values(supabase)) mock.mockReset();
  syncStreak.mockReset();
  resetGameStoreSchemaState();
  resetLeaderboardState();
  resetLeaderboardHoldState();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getLeaderboard from leaderboard_page", () => {
  it("serves one row per player, counted in players", async () => {
    supabase.callRpc.mockResolvedValueOnce({
      total: 51,
      entries: [rpcRow(), rpcRow({ id: "55555555-5555-4555-8555-555555555555", username: "Guest 1234", total_score: 24000 })],
    });

    const board = await getLeaderboard({ limit: 25, page: 1 });

    expect(supabase.callRpc).toHaveBeenCalledWith("leaderboard_page", {
      p_since: null,
      p_challenge_date: null,
      p_limit: 25,
      p_offset: 0,
    });
    expect(supabase.selectRows).not.toHaveBeenCalled();
    expect(board.total).toBe(51);
    expect(board.totalPages).toBe(3);
    expect(board.hasNextPage).toBe(true);
    expect(board.entries.map((entry) => entry.username)).toEqual([
      "Tester42",
      "Guest 1234",
    ]);
    expect(board.entries[0]).toEqual({
      id: "44444444-4444-4444-8444-444444444444",
      username: "Tester42",
      totalScore: 25000,
      roundsPlayed: 5,
      completedAt: "2026-12-15T18:00:00+00:00",
    });
  });

  it("passes the period's start and the page's offset", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T20:00:00Z"));
    supabase.callRpc.mockResolvedValueOnce({ total: 0, entries: [] });

    await getLeaderboard({ period: "weekly", limit: 10, page: 3 });

    expect(supabase.callRpc.mock.calls[0]?.[1]).toEqual({
      p_since: "2026-12-10T20:00:00.000Z",
      p_challenge_date: null,
      p_limit: 10,
      p_offset: 20,
    });
  });

  it("asks for today's Toronto date on the challenge board, and ignores the period", async () => {
    vi.useFakeTimers();
    // 11 p.m. on the 17th in Toronto, already the 18th in UTC.
    vi.setSystemTime(new Date("2026-12-18T04:00:00Z"));
    supabase.callRpc.mockResolvedValueOnce({ total: 0, entries: [] });

    await getLeaderboard({ board: "challenge", period: "weekly" });

    expect(supabase.callRpc.mock.calls[0]?.[1]).toMatchObject({
      p_since: null,
      p_challenge_date: "2026-12-17",
    });
  });

  it("shows an account under its current name", async () => {
    supabase.callRpc.mockResolvedValueOnce({
      total: 1,
      entries: [rpcRow({ user_id: USER_ID, username: "Guest 0042" })],
    });
    supabase.selectRows.mockResolvedValueOnce([
      { user_id: USER_ID, display_name: "Walker" },
    ]);

    const board = await getLeaderboard();

    expect(supabase.selectRows.mock.calls[0]?.[0]).toBe("profiles");
    expect(board.entries[0]?.username).toBe("Walker");
  });
});

describe("getLeaderboard fallback", () => {
  it("serves the plain query, holds left out, when the function is missing, and remembers", async () => {
    supabase.callRpc.mockRejectedValue(
      new Error("Could not find the function public.leaderboard_page")
    );
    supabase.selectRows.mockResolvedValue([rpcRow()]);
    supabase.countRows.mockResolvedValue(1);

    const board = await getLeaderboard({ limit: 25 });
    await getLeaderboard({ limit: 25 });

    expect(board.entries[0]?.username).toBe("Tester42");
    expect(supabase.callRpc).toHaveBeenCalledTimes(1);
    const options = supabase.selectRows.mock.calls[0]![1];
    expect(options.filters).toEqual({
      status: "finished",
      mode: { op: "neq", value: "challenge" },
      board_status: { op: "neq", value: "held" },
    });
    expect(options.order).toBe("total_score.desc,completed_at.asc");
  });

  it("falls back for one request on any other failure, then tries the function again", async () => {
    supabase.callRpc
      .mockRejectedValueOnce(new Error("canceling statement due to statement timeout"))
      .mockResolvedValueOnce({ total: 0, entries: [] });
    supabase.selectRows.mockResolvedValue([]);
    supabase.countRows.mockResolvedValue(0);

    await getLeaderboard();
    await getLeaderboard();

    expect(supabase.callRpc).toHaveBeenCalledTimes(2);
    expect(supabase.selectRows).toHaveBeenCalledTimes(1);
  });

  it("drops the hold filter when the column is missing, and serves the old board", async () => {
    supabase.callRpc.mockRejectedValue(
      new Error("Could not find the function public.leaderboard_page")
    );
    supabase.selectRows
      .mockRejectedValueOnce(new Error("column game_sessions.board_status does not exist"))
      .mockResolvedValue([rpcRow()]);
    supabase.countRows.mockResolvedValue(1);

    const board = await getLeaderboard({ board: "challenge" });
    await getLeaderboard({ board: "challenge" });

    // Not the challenge branch's empty board.
    expect(board.entries).toHaveLength(1);
    expect(supabase.selectRows.mock.calls[1]?.[1].filters).not.toHaveProperty(
      "board_status"
    );
    // And not tried again on the next request.
    expect(supabase.selectRows.mock.calls[2]?.[1].filters).not.toHaveProperty(
      "board_status"
    );
  });

  it("serves the first request on a database missing both the accounts and holds migrations", async () => {
    supabase.callRpc.mockRejectedValue(
      new Error("Could not find the function public.leaderboard_page")
    );
    supabase.selectRows
      .mockRejectedValueOnce(new Error("column game_sessions.user_id does not exist"))
      .mockRejectedValueOnce(new Error("column game_sessions.board_status does not exist"))
      .mockResolvedValue([rpcRow()]);
    supabase.countRows.mockResolvedValue(1);

    const board = await getLeaderboard();

    expect(board.entries).toHaveLength(1);
    expect(supabase.selectRows).toHaveBeenCalledTimes(3);
    const last = supabase.selectRows.mock.calls[2]![1];
    expect(last.columns).not.toContain("user_id");
    // Still leaves challenge games off the global board.
    expect(last.filters).toEqual({
      status: "finished",
      mode: { op: "neq", value: "challenge" },
    });
  });

  it("still fails when nothing is left to give up", async () => {
    supabase.callRpc.mockRejectedValue(
      new Error("Could not find the function public.leaderboard_page")
    );
    supabase.selectRows.mockRejectedValue(new Error("fetch failed"));
    supabase.countRows.mockResolvedValue(0);

    await expect(getLeaderboard()).rejects.toThrow("fetch failed");
    // An unrelated error gives up only the challenge-game filter, once, as
    // before; the hold filter goes only when the error names its column.
    expect(supabase.selectRows).toHaveBeenCalledTimes(2);
  });
});

describe("player keys on a new game", () => {
  const rounds: GameRound[] = [
    { id: "r1", lat: 43.65, lng: -79.38, panoId: "pano", heading: 0, pitch: 0, zoom: 1 } as GameRound,
  ];

  it("stores both keys with the game", async () => {
    supabase.insertRow.mockImplementation(async (_table, row) => row);

    await createGameSession(rounds, {
      playerKeys: { ipKey: "ip-key", clientKey: "client-key" },
    });

    expect(supabase.insertRow.mock.calls[0]?.[1]).toMatchObject({
      ip_key: "ip-key",
      client_key: "client-key",
    });
  });

  it("starts the game without them before the migration is applied", async () => {
    supabase.insertRow
      .mockRejectedValueOnce(
        new Error("Could not find the 'client_key' column of 'game_sessions' in the schema cache")
      )
      .mockImplementation(async (_table, row) => row);

    const { session } = await createGameSession(rounds, {
      playerKeys: { ipKey: "ip-key", clientKey: "client-key" },
    });

    expect(session.id).toBeTruthy();
    expect(supabase.insertRow.mock.calls[1]?.[1]).not.toHaveProperty("ip_key");
    expect(supabase.insertRow.mock.calls[1]?.[2].columns).not.toContain("client_key");
  });
});

describe("the hold check when a game finishes", () => {
  const token = createPlayToken();
  const answer = { lat: 43.6532, lng: -79.3832 };

  function lastRoundRecord(totalSoFar: number) {
    const rounds = Array.from({ length: 5 }, (_, index) => ({
      id: `r${index}`,
      ...answer,
      panoId: `pano-${index}`,
      heading: 0,
      pitch: 0,
      zoom: 1,
    }));
    return {
      id: SESSION_ID,
      username: "Guest 0001",
      rounds,
      current_round_index: 4,
      total_rounds: 5,
      total_score: totalSoFar,
      results: Array.from({ length: 4 }, (_, index) => ({
        roundNumber: index + 1,
        score: totalSoFar / 4,
        distance: 0,
        guessLocation: answer,
        actualLocation: answer,
      })),
      rounds_played: 4,
      status: "in_progress",
      created_at: new Date().toISOString(),
      completed_at: null,
      mode: "classic",
      challenge_date: null,
      round_started_at: new Date().toISOString(),
      play_token_hash: hashPlayToken(token),
      daily_key: null,
      ip_key: "ip-key",
      client_key: "client-key",
    };
  }

  function finishWith(totalSoFar: number) {
    supabase.selectSingleRow.mockResolvedValueOnce(lastRoundRecord(totalSoFar));
    supabase.updateSingleRow.mockImplementation(async (_table, values) =>
      "total_score" in values
        ? { ...lastRoundRecord(totalSoFar), ...values }
        : { id: SESSION_ID }
    );
  }

  it("runs after the game is filed under the account", async () => {
    finishWith(20000);
    supabase.callRpc.mockResolvedValue("held");

    const result = await submitGuess(SESSION_ID, answer, {
      userId: USER_ID,
      playToken: token,
    });

    expect(result.gameFinished).toBe(true);
    expect(result.totalScore).toBe(25000);
    expect(supabase.callRpc).toHaveBeenCalledWith(
      "hold_repeat_top_score",
      expect.objectContaining({ p_session_id: SESSION_ID })
    );
    const attribution = supabase.updateSingleRow.mock.calls.findIndex(
      ([, values]) => "user_id" in values
    );
    expect(attribution).toBeGreaterThan(-1);
    expect(supabase.updateSingleRow.mock.invocationCallOrder[attribution]).toBeLessThan(
      supabase.callRpc.mock.invocationCallOrder[0]!
    );
  });

  it("is skipped for a game that finishes below the top-score line", async () => {
    finishWith(12000);

    const result = await submitGuess(SESSION_ID, answer, { playToken: token });

    expect(result.totalScore).toBe(17000);
    expect(supabase.callRpc).not.toHaveBeenCalled();
  });

  it("cannot fail the guess", async () => {
    finishWith(20000);
    supabase.callRpc.mockRejectedValue(new Error("connection reset"));

    const result = await submitGuess(SESSION_ID, answer, { playToken: token });

    expect(result.gameFinished).toBe(true);
    expect(result.totalScore).toBe(25000);
  });
});

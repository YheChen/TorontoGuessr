import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const supabase = vi.hoisted(() => ({
  callRpc: vi.fn(),
  countRows: vi.fn(),
  selectRows: vi.fn(),
  updateSingleRow: vi.fn(),
}));
vi.mock("../src/supabase.js", () => supabase);

import {
  DEFAULT_HOLD_ALLOWED,
  DEFAULT_HOLD_MIN_SCORE,
  getHoldMinScore,
  getHoldRule,
  holdIfRepeatTopScore,
  listLeaderboardHolds,
  resetLeaderboardHoldState,
  setLeaderboardHold,
} from "../src/leaderboard-holds.js";
import { isHttpError, type HttpError } from "../src/http-utils.js";

const GAME_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

async function httpError(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    if (isHttpError(error)) return error;
    throw error;
  }
  throw new Error("expected an HTTP error");
}

function holdRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: GAME_ID,
    username: "Tester42",
    total_score: 25000,
    mode: "classic",
    created_at: "2026-10-20T15:00:00.000Z",
    completed_at: "2026-10-20T15:03:05.000Z",
    user_id: null,
    board_status: "held",
    held_reason: "repeat-top-score",
    ip_key: "abcdef0123456789abcdef0123456789",
    client_key: "0123456789abcdef0123456789abcdef",
    ...overrides,
  };
}

beforeEach(() => {
  for (const mock of Object.values(supabase)) mock.mockReset();
  resetLeaderboardHoldState();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getHoldRule", () => {
  it("defaults to two top scores of at least 24,500 a day", () => {
    expect(getHoldRule({})).toEqual({
      minScore: DEFAULT_HOLD_MIN_SCORE,
      allowed: DEFAULT_HOLD_ALLOWED,
      windowHours: 24,
    });
    expect(DEFAULT_HOLD_MIN_SCORE).toBe(24_500);
    expect(DEFAULT_HOLD_ALLOWED).toBe(2);
  });

  it("can be switched off", () => {
    expect(getHoldRule({ LEADERBOARD_HOLD_ALLOWED: "off" })).toBeNull();
    expect(getHoldRule({ LEADERBOARD_HOLD_ALLOWED: " OFF " })).toBeNull();
  });

  it("takes 0 to mean every top score waits for review", () => {
    expect(getHoldRule({ LEADERBOARD_HOLD_ALLOWED: "0" })?.allowed).toBe(0);
  });

  it("falls back to the default on a typo, never to off, and says so once", () => {
    expect(getHoldRule({ LEADERBOARD_HOLD_ALLOWED: "two" })?.allowed).toBe(2);
    expect(getHoldRule({ LEADERBOARD_HOLD_ALLOWED: "-1" })?.allowed).toBe(2);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("reads the top-score line, refusing scores no game can have", () => {
    expect(getHoldMinScore({ LEADERBOARD_HOLD_MIN_SCORE: "25000" })).toBe(25000);
    expect(getHoldMinScore({ LEADERBOARD_HOLD_MIN_SCORE: "0" })).toBe(24500);
    expect(getHoldMinScore({ LEADERBOARD_HOLD_MIN_SCORE: "25001" })).toBe(24500);
    expect(getHoldMinScore({ LEADERBOARD_HOLD_MIN_SCORE: "24,000" })).toBe(24500);
  });
});

describe("holdIfRepeatTopScore", () => {
  it("does not touch the database below the top-score line", async () => {
    expect(await holdIfRepeatTopScore(GAME_ID, 24_499)).toBeNull();
    expect(supabase.callRpc).not.toHaveBeenCalled();
  });

  it("asks the database at the line and reports what it decided", async () => {
    supabase.callRpc.mockResolvedValue("held");
    expect(await holdIfRepeatTopScore(GAME_ID, 24_500)).toBe("held");
    expect(supabase.callRpc).toHaveBeenCalledWith("hold_repeat_top_score", {
      p_session_id: GAME_ID,
      p_min_score: 24_500,
      p_allowed: 2,
      p_window_hours: 24,
    });
  });

  it("passes the configured rule through", async () => {
    vi.stubEnv("LEADERBOARD_HOLD_MIN_SCORE", "25000");
    vi.stubEnv("LEADERBOARD_HOLD_ALLOWED", "1");
    supabase.callRpc.mockResolvedValue("eligible");
    expect(await holdIfRepeatTopScore(GAME_ID, 24_900)).toBeNull();
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBe("eligible");
    expect(supabase.callRpc).toHaveBeenCalledTimes(1);
    expect(supabase.callRpc.mock.calls[0]?.[1]).toMatchObject({
      p_min_score: 25_000,
      p_allowed: 1,
    });
  });

  it("does nothing while the rule is off", async () => {
    vi.stubEnv("LEADERBOARD_HOLD_ALLOWED", "off");
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBeNull();
    expect(supabase.callRpc).not.toHaveBeenCalled();
  });

  it("never throws, and stops asking once the function is known missing", async () => {
    supabase.callRpc.mockRejectedValue(
      new Error("Could not find the function public.hold_repeat_top_score")
    );
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBeNull();
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBeNull();
    expect(supabase.callRpc).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("leaves the game on the boards on any other failure, and tries again next time", async () => {
    supabase.callRpc.mockRejectedValueOnce(new Error("socket hang up"));
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBeNull();
    supabase.callRpc.mockResolvedValueOnce("held");
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBe("held");
  });

  it("ignores a reply it does not understand", async () => {
    supabase.callRpc.mockResolvedValue({ unexpected: true });
    expect(await holdIfRepeatTopScore(GAME_ID, 25_000)).toBeNull();
  });
});

describe("listLeaderboardHolds", () => {
  it("lists every held game, newest first", async () => {
    supabase.selectRows.mockResolvedValueOnce([holdRecord()]);
    supabase.countRows.mockResolvedValueOnce(1);

    const result = await listLeaderboardHolds({ view: "held", page: 1 });

    const [table, options] = supabase.selectRows.mock.calls[0]!;
    expect(table).toBe("game_sessions");
    expect(options.filters).toEqual({ status: "finished", board_status: "held" });
    expect(options.order).toBe("completed_at.desc,id.asc");
    expect(options.limit).toBe(50);
    expect(options.offset).toBe(0);
    expect(result.total).toBe(1);
    expect(result.entries).toEqual([
      {
        id: GAME_ID,
        username: "Tester42",
        accountName: null,
        userId: null,
        totalScore: 25000,
        mode: "classic",
        startedAt: "2026-10-20T15:00:00.000Z",
        completedAt: "2026-10-20T15:03:05.000Z",
        durationSeconds: 185,
        boardStatus: "held",
        heldReason: "repeat-top-score",
        ipGroup: "abcdef",
        browserGroup: "012345",
      },
    ]);
  });

  it("lists top scores in any status for the other view, and pages", async () => {
    supabase.selectRows.mockResolvedValueOnce([]);
    supabase.countRows.mockResolvedValueOnce(120);

    const result = await listLeaderboardHolds({ view: "top", page: 3 });

    const options = supabase.selectRows.mock.calls[0]![1];
    expect(options.filters).toEqual({
      status: "finished",
      total_score: { op: "gte", value: 24_500 },
    });
    expect(options.offset).toBe(100);
    expect(result.totalPages).toBe(3);
    expect(result.hasNextPage).toBe(false);
    expect(result.hasPreviousPage).toBe(true);
  });

  it("names the account that played a game", async () => {
    supabase.selectRows
      .mockResolvedValueOnce([holdRecord({ user_id: USER_ID, username: "Guest 0042" })])
      .mockResolvedValueOnce([{ user_id: USER_ID, display_name: "Walker" }]);
    supabase.countRows.mockResolvedValueOnce(1);

    const result = await listLeaderboardHolds({ view: "held", page: 1 });

    expect(supabase.selectRows.mock.calls[1]?.[0]).toBe("profiles");
    expect(result.entries[0]).toMatchObject({
      accountName: "Walker",
      userId: USER_ID,
      username: "Guest 0042",
    });
  });

  it("says the migration is missing rather than failing obscurely", async () => {
    supabase.selectRows.mockRejectedValueOnce(
      new Error("column game_sessions.board_status does not exist")
    );
    supabase.countRows.mockResolvedValueOnce(0);

    const error = await httpError(listLeaderboardHolds({ view: "held", page: 1 }));
    expect(error.statusCode).toBe(503);
    expect(error.message).toContain("add_leaderboard_holds.sql");
  });
});

describe("setLeaderboardHold", () => {
  it("holds a game by hand", async () => {
    supabase.updateSingleRow.mockResolvedValueOnce(
      holdRecord({ held_reason: "admin" })
    );

    const entry = await setLeaderboardHold(GAME_ID, "hold");

    expect(supabase.updateSingleRow).toHaveBeenCalledWith(
      "game_sessions",
      { board_status: "held", held_reason: "admin" },
      expect.objectContaining({ filters: { id: GAME_ID, status: "finished" } })
    );
    expect(entry.heldReason).toBe("admin");
  });

  it("releases a game, keeping the reason it was held", async () => {
    supabase.updateSingleRow.mockResolvedValueOnce(
      holdRecord({ board_status: "released" })
    );

    const entry = await setLeaderboardHold(GAME_ID, "release");

    expect(supabase.updateSingleRow.mock.calls[0]?.[1]).toEqual({
      board_status: "released",
    });
    expect(entry).toMatchObject({
      boardStatus: "released",
      heldReason: "repeat-top-score",
    });
  });

  it("answers 404 for a game that is not a finished one", async () => {
    supabase.updateSingleRow.mockResolvedValueOnce(null);
    const error = await httpError(setLeaderboardHold(GAME_ID, "hold"));
    expect(error.statusCode).toBe(404);
  });

  it("says the migration is missing", async () => {
    supabase.updateSingleRow.mockRejectedValueOnce(
      new Error("Could not find the 'board_status' column of 'game_sessions' in the schema cache")
    );
    const error = await httpError(setLeaderboardHold(GAME_ID, "release"));
    expect(error.statusCode).toBe(503);
  });
});

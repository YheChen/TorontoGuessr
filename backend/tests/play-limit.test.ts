import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callRpc = vi.hoisted(() => vi.fn());
vi.mock("../src/supabase.js", () => ({ callRpc }));

import {
  claimDailyGames,
  DEFAULT_DAILY_GAME_LIMIT,
  getDailyGameLimit,
  getPacificDateKey,
  nextPacificMidnight,
  PLAY_LIMIT_CODE,
  releaseDailyGames,
  resetPlayLimitWarnings,
  withDailyGames,
} from "../src/play-limit.js";
import { isHttpError, type HttpError } from "../src/http-utils.js";

const at = (iso: string) => new Date(iso);

async function refusal(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    if (isHttpError(error)) return error;
    throw error;
  }
  throw new Error("expected the claim to be refused");
}

beforeEach(() => {
  callRpc.mockReset();
  resetPlayLimitWarnings();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getPacificDateKey", () => {
  it("turns over at midnight Pacific, in standard and daylight time", () => {
    expect(getPacificDateKey(at("2026-12-10T07:59:00Z"))).toBe("2026-12-09");
    expect(getPacificDateKey(at("2026-12-10T08:00:00Z"))).toBe("2026-12-10");
    expect(getPacificDateKey(at("2026-07-01T06:59:00Z"))).toBe("2026-06-30");
    expect(getPacificDateKey(at("2026-07-01T07:00:00Z"))).toBe("2026-07-01");
  });

  it("is the Pacific date, not Toronto's", () => {
    // 12:30 a.m. on the 10th in Toronto is still 9:30 p.m. on the 9th in
    // Vancouver, and Google's quota day is the Pacific one.
    expect(getPacificDateKey(at("2026-12-10T05:30:00Z"))).toBe("2026-12-09");
  });
});

describe("nextPacificMidnight", () => {
  it.each([
    ["winter", "2026-12-09T20:00:00Z", "2026-12-10T08:00:00.000Z"],
    ["summer", "2026-07-01T06:30:00Z", "2026-07-01T07:00:00.000Z"],
    ["evening before clocks go forward", "2026-03-08T04:00:00Z", "2026-03-08T08:00:00.000Z"],
    ["day clocks go forward", "2026-03-08T19:00:00Z", "2026-03-09T07:00:00.000Z"],
    ["day before clocks go back", "2026-10-31T19:00:00Z", "2026-11-01T07:00:00.000Z"],
    ["day clocks go back", "2026-11-01T20:00:00Z", "2026-11-02T08:00:00.000Z"],
    ["new year's eve", "2026-12-31T20:00:00Z", "2027-01-01T08:00:00.000Z"],
  ])("%s", (_label, now, expected) => {
    expect(nextPacificMidnight(at(now)).toISOString()).toBe(expected);
  });

  it("is always 3 a.m. in Toronto", () => {
    const toronto = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h23",
    });
    for (const now of [
      "2026-01-15T12:00:00Z",
      "2026-03-08T19:00:00Z",
      "2026-07-01T12:00:00Z",
      "2026-11-01T20:00:00Z",
    ]) {
      expect(toronto.format(nextPacificMidnight(at(now)))).toBe("03:00");
    }
  });
});

describe("getDailyGameLimit", () => {
  it("defaults to 155", () => {
    expect(DEFAULT_DAILY_GAME_LIMIT).toBe(155);
    expect(getDailyGameLimit({})).toBe(155);
    expect(getDailyGameLimit({ DAILY_GAME_LIMIT: "" })).toBe(155);
  });

  it("takes a whole number from DAILY_GAME_LIMIT, including 0", () => {
    expect(getDailyGameLimit({ DAILY_GAME_LIMIT: "200" })).toBe(200);
    expect(getDailyGameLimit({ DAILY_GAME_LIMIT: " 40 " })).toBe(40);
    expect(getDailyGameLimit({ DAILY_GAME_LIMIT: "0" })).toBe(0);
  });

  it("falls back to the default, not to no limit, on a bad value", () => {
    for (const value of ["abc", "-5", "12.5", "1e3"]) {
      expect(getDailyGameLimit({ DAILY_GAME_LIMIT: value })).toBe(155);
    }
  });
});

describe("claimDailyGames", () => {
  const now = at("2026-12-09T20:00:00Z");

  it("claims against today's Pacific date and the limit", async () => {
    callRpc.mockResolvedValue([{ allowed: true, used: 12 }]);

    await expect(claimDailyGames(1, now)).resolves.toEqual({
      day: "2026-12-09",
      count: 1,
    });
    expect(callRpc).toHaveBeenCalledWith("claim_daily_games", {
      p_day: "2026-12-09",
      p_count: 1,
      p_limit: 155,
    });
  });

  it("uses DAILY_GAME_LIMIT when set", async () => {
    vi.stubEnv("DAILY_GAME_LIMIT", "7");
    callRpc.mockResolvedValue([{ allowed: true, used: 3 }]);

    await claimDailyGames(4, now);
    expect(callRpc).toHaveBeenCalledWith(
      "claim_daily_games",
      expect.objectContaining({ p_count: 4, p_limit: 7 })
    );
  });

  it("accepts a single row as well as a list", async () => {
    callRpc.mockResolvedValue({ allowed: true, used: 1 });
    await expect(claimDailyGames(1, now)).resolves.toEqual({
      day: "2026-12-09",
      count: 1,
    });
  });

  it("refuses with a 429 the frontend can recognise", async () => {
    callRpc.mockResolvedValue([{ allowed: false, used: 155 }]);

    const error = await refusal(claimDailyGames(1, now));
    expect(error.statusCode).toBe(429);
    expect(error.details).toEqual({
      code: PLAY_LIMIT_CODE,
      resetsAt: "2026-12-10T08:00:00.000Z",
    });
    expect(error.message).toBe(
      "That's all the games for today. New games open at 3 a.m. Toronto time."
    );
  });

  it("tells a lobby how many games are left when it needs more", async () => {
    callRpc.mockResolvedValue([{ allowed: false, used: 153 }]);
    const error = await refusal(claimDailyGames(4, now));
    expect(error.message).toBe(
      "Only 2 games are left today, and this lobby needs 4, one per player. New games open at 3 a.m. Toronto time."
    );

    callRpc.mockResolvedValue([{ allowed: false, used: 154 }]);
    expect((await refusal(claimDailyGames(3, now))).message).toMatch(
      /^Only 1 game is left today, and this lobby needs 3/
    );

    callRpc.mockResolvedValue([{ allowed: false, used: 155 }]);
    expect((await refusal(claimDailyGames(3, now))).message).toMatch(
      /^That's all the games for today\./
    );
  });

  it("fails closed with a 503 until the migration is applied", async () => {
    callRpc.mockRejectedValue(
      new Error(
        "Could not find the function public.claim_daily_games(p_count, p_day, p_limit) in the schema cache"
      )
    );

    const error = await refusal(claimDailyGames(1, now));
    expect(error.statusCode).toBe(503);
  });

  it("passes other database errors through untouched", async () => {
    const failure = new Error("connection reset");
    callRpc.mockRejectedValue(failure);
    await expect(claimDailyGames(1, now)).rejects.toBe(failure);
  });

  it("reports a malformed reply as a server error, not a bad request", async () => {
    callRpc.mockResolvedValue([]);
    const error = await claimDailyGames(1, now).catch((caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).not.toBe("ZodError");
    expect(isHttpError(error)).toBe(false);
  });
});

describe("releaseDailyGames", () => {
  it("gives the games back to the day they were claimed on", async () => {
    callRpc.mockResolvedValue(null);
    await releaseDailyGames({ day: "2026-12-09", count: 3 });
    expect(callRpc).toHaveBeenCalledWith("release_daily_games", {
      p_day: "2026-12-09",
      p_count: 3,
    });
  });

  it("never throws, because it runs while another error is on its way out", async () => {
    callRpc.mockRejectedValue(new Error("connection reset"));
    await expect(
      releaseDailyGames({ day: "2026-12-09", count: 1 })
    ).resolves.toBeUndefined();
  });
});

describe("withDailyGames", () => {
  it("keeps the claim when the start succeeds", async () => {
    callRpc.mockResolvedValueOnce([{ allowed: true, used: 1 }]);

    await expect(withDailyGames(1, async () => "started")).resolves.toBe(
      "started"
    );
    expect(callRpc).toHaveBeenCalledTimes(1);
  });

  it("gives the claim back and rethrows when the start fails", async () => {
    callRpc
      .mockResolvedValueOnce([{ allowed: true, used: 1 }])
      .mockResolvedValueOnce(null);
    const failure = new Error("You have already played today's daily challenge.");

    await expect(
      withDailyGames(1, async () => {
        throw failure;
      })
    ).rejects.toBe(failure);
    expect(callRpc).toHaveBeenLastCalledWith(
      "release_daily_games",
      expect.objectContaining({ p_count: 1 })
    );
  });

  it("never starts a game the limit refused", async () => {
    callRpc.mockResolvedValueOnce([{ allowed: false, used: 155 }]);
    const start = vi.fn(async () => "started");

    await expect(withDailyGames(1, start)).rejects.toMatchObject({
      statusCode: 429,
    });
    expect(start).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { ApiError, toApiError } from "@/lib/api-error";
import {
  formatPlayLimitReset,
  isPlayLimitError,
  PLAY_LIMIT_CODE,
} from "@/lib/play-limit";

const normalize = (text: string) => text.replace(/\s/g, " ");

describe("toApiError", () => {
  it("keeps the server's sentence as the message", () => {
    const error = toApiError(409, { error: "You have already played." });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("You have already played.");
    expect(error.status).toBe(409);
    expect(error.code).toBeNull();
    expect(error.resetsAt).toBeNull();
  });

  it("keeps the code and reset time of a daily limit refusal", () => {
    const error = toApiError(429, {
      error: "That's all the games for today.",
      code: PLAY_LIMIT_CODE,
      resetsAt: "2026-12-10T08:00:00.000Z",
    });
    expect(error.code).toBe(PLAY_LIMIT_CODE);
    expect(error.resetsAt).toBe("2026-12-10T08:00:00.000Z");
  });

  it("falls back to the status when the body says nothing usable", () => {
    expect(toApiError(502, null).message).toBe("Request failed with 502");
    expect(toApiError(500, { error: 42 }).message).toBe(
      "Request failed with 500"
    );
  });
});

describe("isPlayLimitError", () => {
  it("is true only for the limit's code", () => {
    expect(
      isPlayLimitError(new ApiError("x", { status: 429, code: PLAY_LIMIT_CODE }))
    ).toBe(true);
    // The per-address rate limit is also a 429, and is not the daily limit.
    expect(isPlayLimitError(new ApiError("x", { status: 429 }))).toBe(false);
    expect(isPlayLimitError(new Error("PLAY_LIMIT_REACHED"))).toBe(false);
    expect(isPlayLimitError(null)).toBe(false);
  });
});

describe("formatPlayLimitReset", () => {
  it("shows midnight Pacific as Toronto time, all year", () => {
    expect(normalize(formatPlayLimitReset("2026-12-10T08:00:00.000Z"))).toBe(
      "3 a.m."
    );
    expect(normalize(formatPlayLimitReset("2026-07-01T07:00:00.000Z"))).toBe(
      "3 a.m."
    );
  });

  it("includes minutes only when the time is not on the hour", () => {
    expect(normalize(formatPlayLimitReset("2026-12-10T08:30:00.000Z"))).toBe(
      "3:30 a.m."
    );
  });

  it("falls back to 3 a.m. without a usable instant", () => {
    expect(formatPlayLimitReset(null)).toBe("3 a.m.");
    expect(formatPlayLimitReset("not a date")).toBe("3 a.m.");
  });
});

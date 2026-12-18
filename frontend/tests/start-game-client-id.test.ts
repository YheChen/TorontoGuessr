// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-base-url", () => ({ resolveApiBaseUrl: () => "https://api.test" }));
vi.mock("@/lib/auth-client", () => ({
  getSession: vi.fn(async () => null),
  refreshSession: vi.fn(async () => null),
}));

import { startGame } from "@/lib/api";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ sessionId: "s" }), { status: 200 })
  );
  vi.stubGlobal("fetch", fetchMock);
  window.localStorage.setItem("tg_client_id", "browser-1");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sentHeaders(): Record<string, string> {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return init.headers as Record<string, string>;
}

describe("startGame", () => {
  // The leaderboard hold rule recognises a guest by browser as well as by IP, so
  // every mode sends the id now, not only the daily.
  it.each(["classic", "daily", "challenge"] as const)(
    "sends the browser id for a %s game",
    async (mode) => {
      await startGame(mode, mode === "challenge" ? "ABC234" : null);
      expect(sentHeaders()["x-client-id"]).toBe("browser-1");
    }
  );

  it("still starts a game when storage is unavailable", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    await startGame("classic");
    expect(sentHeaders()).not.toHaveProperty("x-client-id");
  });
});

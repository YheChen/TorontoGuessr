// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HoldEntry, HoldListResponse } from "@/lib/types";

const api = vi.hoisted(() => ({
  fetchLeaderboardHolds: vi.fn(),
  updateLeaderboardHold: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

import LeaderboardHoldsPage from "@/app/admin/leaderboard-holds/page";

function entry(overrides: Partial<HoldEntry> = {}): HoldEntry {
  return {
    id: "11111111-1111-4111-8111-111111111111",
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
    ...overrides,
  };
}

function list(entries: HoldEntry[], overrides: Partial<HoldListResponse> = {}): HoldListResponse {
  return {
    view: "held",
    minScore: 24500,
    rule: { minScore: 24500, allowed: 2, windowHours: 24 },
    entries,
    total: entries.length,
    page: 1,
    limit: 50,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
    ...overrides,
  };
}

beforeEach(() => {
  api.fetchLeaderboardHolds.mockReset();
  api.updateLeaderboardHold.mockReset();
});

describe("Leaderboard holds admin page", () => {
  it("asks for the token before loading anything", () => {
    render(<LeaderboardHoldsPage />);
    expect(screen.getByLabelText("Admin review token")).toBeTruthy();
    expect(api.fetchLeaderboardHolds).not.toHaveBeenCalled();
  });

  it("connects with a typed token, remembers it, and forgets it on Clear", async () => {
    api.fetchLeaderboardHolds.mockResolvedValue(list([entry()]));
    render(<LeaderboardHoldsPage />);

    fireEvent.change(screen.getByLabelText("Admin review token"), {
      target: { value: " typed " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    expect(await screen.findByText("Tester42")).toBeTruthy();
    expect(api.fetchLeaderboardHolds).toHaveBeenCalledWith("held", 1, "typed");
    expect(window.localStorage.getItem("adminReviewToken")).toBe("typed");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("Tester42")).toBeNull();
    expect(window.localStorage.getItem("adminReviewToken")).toBeNull();
    expect((screen.getByLabelText("Admin review token") as HTMLInputElement).value).toBe("");
  });

  it("opens with the stored token and lists held games with the rule", async () => {
    window.localStorage.setItem("adminReviewToken", "secret");
    api.fetchLeaderboardHolds.mockResolvedValue(list([entry()]));

    render(<LeaderboardHoldsPage />);

    const row = (await screen.findByText("Tester42")).closest("tr")!;
    expect(api.fetchLeaderboardHolds).toHaveBeenCalledWith("held", 1, "secret");
    expect(within(row).getByText("25,000")).toBeTruthy();
    expect(within(row).getByText("3:05")).toBeTruthy();
    expect(within(row).getByText("Repeat top score")).toBeTruthy();
    expect(within(row).getByText("abcdef · 012345")).toBeTruthy();
    expect(
      screen.getByText(/already has 2 in the last 24 hours/)
    ).toBeTruthy();
  });

  it("releases a held game and shows the change in place", async () => {
    window.localStorage.setItem("adminReviewToken", "secret");
    api.fetchLeaderboardHolds.mockResolvedValue(list([entry()]));
    api.updateLeaderboardHold.mockResolvedValue({
      game: entry({ boardStatus: "released" }),
    });

    render(<LeaderboardHoldsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Release Tester42/ }));

    await waitFor(() =>
      expect(api.updateLeaderboardHold).toHaveBeenCalledWith(
        "11111111-1111-4111-8111-111111111111",
        "release",
        "secret"
      )
    );
    expect(await screen.findByText("Released")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Released Tester42");
    expect(screen.getByRole("button", { name: /Hold Tester42/ })).toBeTruthy();
  });

  it("switches to every top score, under the account's name", async () => {
    window.localStorage.setItem("adminReviewToken", "secret");
    api.fetchLeaderboardHolds
      .mockResolvedValueOnce(list([]))
      .mockResolvedValueOnce(
        list(
          [entry({ boardStatus: "eligible", heldReason: null, accountName: "Walker", userId: "u" })],
          { view: "top" }
        )
      );

    render(<LeaderboardHoldsPage />);
    expect(await screen.findByText("No game is held.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Top scores" }));

    expect(await screen.findByText("Walker")).toBeTruthy();
    expect(api.fetchLeaderboardHolds).toHaveBeenLastCalledWith("top", 1, "secret");
    expect(screen.getByText("Shown")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Hold Walker/ })).toBeTruthy();
  });

  it("shows the server's explanation when the list cannot load", async () => {
    window.localStorage.setItem("adminReviewToken", "secret");
    api.fetchLeaderboardHolds.mockRejectedValue(
      new Error("Leaderboard holds are not set up yet. Apply backend/supabase/add_leaderboard_holds.sql.")
    );

    render(<LeaderboardHoldsPage />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "add_leaderboard_holds.sql"
    );
  });
});

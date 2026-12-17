// @vitest-environment jsdom
import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthCallbackClient } from "@/app/auth/callback/callback-client";

const { exchange, getSession } = vi.hoisted(() => ({
  exchange: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ getSession }));
vi.mock("@/lib/supabase-client", () => ({
  isSupabaseConfigured: true,
  getSupabaseClient: () => ({ auth: { exchangeCodeForSession: exchange } }),
}));

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.resetAllMocks();
});

describe("the sign-in callback in Strict Mode", () => {
  it("shows the result of a single code exchange and clears the URL", async () => {
    window.history.replaceState(null, "", "/auth/callback?code=example");
    exchange.mockResolvedValue({ error: null });
    render(
      <StrictMode>
        <AuthCallbackClient />
      </StrictMode>,
    );
    expect(await screen.findByText("You’re signed in")).toBeTruthy();
    expect(exchange).toHaveBeenCalledExactlyOnceWith("example");
    expect(window.location.search).toBe("");
  });

  it("leaves the loading screen when there is no link or session", async () => {
    getSession.mockResolvedValue(null);
    render(
      <StrictMode>
        <AuthCallbackClient />
      </StrictMode>,
    );
    expect(await screen.findByText("Nothing to confirm")).toBeTruthy();
    expect(exchange).not.toHaveBeenCalled();
  });

  it("offers a way back when the session check fails", async () => {
    getSession.mockRejectedValue(new Error("offline"));
    render(
      <StrictMode>
        <AuthCallbackClient />
      </StrictMode>,
    );
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("Check your connection"),
    );
    expect(
      screen.getByRole("link", { name: "Back home" }).getAttribute("href"),
    ).toBe("/");
  });
});

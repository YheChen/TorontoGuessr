// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const deleteAccount = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/api", () => ({ deleteAccount: () => deleteAccount() }));
vi.mock("@/lib/auth-client", () => ({ signOut: () => signOut() }));

import { DeleteAccount } from "@/components/delete-account";

function openAndConfirm() {
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  const dialog = screen.getByRole("alertdialog");
  expect(deleteAccount).not.toHaveBeenCalled();
  fireEvent.click(
    [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === "Delete account",
    )!,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.setItem("tg_streak", "{}");
  window.localStorage.setItem("tg_leaderboard_name", "Yanzhen");
});

describe("DeleteAccount", () => {
  it("asks first, then deletes, signs out and forgets the browser copy", async () => {
    deleteAccount.mockResolvedValue({ deleted: true });
    // The identity is already gone, so signing out may well fail.
    signOut.mockRejectedValue(new Error("no such user"));
    const onDeleted = vi.fn();
    render(<DeleteAccount onDeleted={onDeleted} />);
    openAndConfirm();

    await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    expect(signOut).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("tg_streak")).toBeNull();
    expect(window.localStorage.getItem("tg_leaderboard_name")).toBeNull();
  });

  it("keeps everything and says why when the deletion fails", async () => {
    deleteAccount.mockRejectedValue(new Error("Accounts are not available yet."));
    const onDeleted = vi.fn();
    render(<DeleteAccount onDeleted={onDeleted} />);
    openAndConfirm();

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /not available yet/,
    );
    expect(onDeleted).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("tg_streak")).not.toBeNull();
  });
});

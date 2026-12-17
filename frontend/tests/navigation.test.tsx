// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Navbar } from "@/components/site/navbar";

vi.mock("next/navigation", () => ({ usePathname: () => "/lobby/ABC234" }));
vi.mock("@/components/site/account-menu", () => ({ AccountMenu: () => null }));

describe("Site navigation", () => {
  it("marks only Multiplayer as current inside a room", () => {
    render(<Navbar />);
    const main = screen.getByRole("navigation", { name: "Main" });
    const current = within(main).getByRole("link", { current: "page" });
    expect(current.getAttribute("href")).toBe("/lobby");
  });

  it("returns focus to the menu button when dismissed with Escape", () => {
    render(<Navbar />);
    const button = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(button);
    const menu = screen.getByRole("navigation", { name: "Mobile" });
    within(menu).getByRole("link", { name: "Stats" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
    expect(screen.queryByRole("navigation", { name: "Mobile" })).toBeNull();
  });

  it("closes the menu when focus moves into the page", () => {
    render(
      <>
        <Navbar />
        <button>Page action</button>
      </>,
    );
    const button = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(button);
    fireEvent.focusIn(screen.getByRole("button", { name: "Page action" }));
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});

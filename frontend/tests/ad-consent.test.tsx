// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { AdChoices, AdConsent } from "@/components/site/ad-consent";
import { readAdConsent, resetAdConsent, writeAdConsent } from "@/lib/ad-consent";
import { adsAllowedOn } from "@/lib/ads";

const adScript = () =>
  document.querySelector('script[src*="googlesyndication"]');

function setPrivacySignal(value: boolean | undefined) {
  Object.defineProperty(navigator, "globalPrivacyControl", {
    configurable: true,
    value,
  });
}

beforeEach(() => {
  pathname = "/";
  resetAdConsent();
  setPrivacySignal(undefined);
});

afterEach(() => {
  adScript()?.remove();
  delete (window as { dataLayer?: unknown }).dataLayer;
});

describe("ad consent", () => {
  it("loads no ad code until the visitor allows it", () => {
    render(<AdConsent />);
    expect(screen.getByRole("region", { name: "Ad cookies" })).toBeTruthy();
    expect(adScript()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Allow ads" }));
    expect(adScript()).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Ad cookies" })).toBeNull();
  });

  it("sends the Consent Mode v2 signals, denied first", () => {
    writeAdConsent("granted");
    render(<AdConsent />);
    const sent = (window as unknown as { dataLayer: IArguments[] }).dataLayer.map(
      (entry) => Array.from(entry),
    );
    expect(sent[0]?.slice(0, 2)).toEqual(["consent", "default"]);
    expect(sent[0]?.[2]).toMatchObject({
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    expect(sent[1]?.slice(0, 2)).toEqual(["consent", "update"]);
    expect(sent[1]?.[2]).toMatchObject({ ad_user_data: "granted" });
  });

  it("remembers a no and never asks again", () => {
    const { unmount } = render(<AdConsent />);
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    unmount();
    resetAdConsent();
    render(<AdConsent />);
    expect(screen.queryByRole("region", { name: "Ad cookies" })).toBeNull();
    expect(adScript()).toBeNull();
  });

  it("stays away from games, lobbies and account pages", () => {
    writeAdConsent("granted");
    for (const path of ["/game", "/lobby", "/lobby/ABC234", "/me", "/privacy"]) {
      expect(adsAllowedOn(path)).toBe(false);
      pathname = path;
      render(<AdConsent />).unmount();
    }
    expect(adScript()).toBeNull();
  });

  it("loads the game fresh when leaving a page that has ads", () => {
    writeAdConsent("granted");
    render(
      <>
        <a href="/game">Play</a>
        <a href="/about">About</a>
        <AdConsent />
      </>,
    );
    // fireEvent returns false once a handler has taken the click over.
    expect(fireEvent.click(screen.getByText("Play"))).toBe(false);
    expect(fireEvent.click(screen.getByText("Play"), { metaKey: true })).toBe(true);
  });

  it("treats Global Privacy Control as a no until told otherwise", () => {
    setPrivacySignal(true);
    expect(readAdConsent()).toBe("denied");
    writeAdConsent("granted");
    expect(readAdConsent()).toBe("granted");
  });

  it("asks again once an answer is over a year old", () => {
    writeAdConsent("granted", Date.now() - 400 * 24 * 60 * 60 * 1000);
    resetAdConsent();
    expect(readAdConsent()).toBe("unanswered");
  });

  it("lets a visitor change their mind on the privacy page", () => {
    pathname = "/privacy";
    render(<AdChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Turn ads off" }));
    expect(screen.getByRole("status").textContent).toMatch(/are off/);
    expect(readAdConsent()).toBe("denied");
  });
});

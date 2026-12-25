import { useSyncExternalStore } from "react";

/**
 * The visitor's answer about ad cookies, kept in this browser.
 *
 * Nothing from Google's ad network loads until the answer is "granted", for
 * every visitor and not only where the law asks for it. That is simpler to get
 * right than guessing a location, and it covers the EEA, the UK and California.
 *
 * Umami is not affected. It sets no cookies, so it does not wait for this.
 */
export type AdConsent = "granted" | "denied";

/** What the page can know: an answer, no answer yet, or not read yet. */
export type AdConsentState = AdConsent | "unanswered" | "unknown";

const STORAGE_KEY = "tg_ad_consent";

/** Ask again after about 13 months, or a "no" would outlive its reasons. */
const MAX_AGE_MS = 395 * 24 * 60 * 60 * 1000;

const listeners = new Set<() => void>();
/** Holds the answer for this visit when storage is blocked. */
let sessionAnswer: AdConsent | null = null;

/** Global Privacy Control, a browser-level "do not sell or share" signal. */
export function hasPrivacySignal(): boolean {
  return (
    typeof navigator !== "undefined" &&
    (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl ===
      true
  );
}

export function readAdConsent(now = Date.now()): AdConsentState {
  if (typeof window === "undefined") {
    return "unknown";
  }
  try {
    const [answer, answeredAt] = (
      window.localStorage.getItem(STORAGE_KEY) ?? ""
    ).split("|");
    const age = now - Number(answeredAt);
    if (
      (answer === "granted" || answer === "denied") &&
      age >= 0 &&
      age < MAX_AGE_MS
    ) {
      return answer;
    }
  } catch {
    // Storage blocked: fall through to this visit's answer.
  }
  // The signal counts as a "no" until the visitor explicitly says otherwise.
  return sessionAnswer ?? (hasPrivacySignal() ? "denied" : "unanswered");
}

export function writeAdConsent(answer: AdConsent, now = Date.now()): void {
  sessionAnswer = answer;
  try {
    window.localStorage.setItem(STORAGE_KEY, `${answer}|${now}`);
  } catch {
    // Storage blocked. The answer holds for this visit.
  }
  for (const notify of listeners) notify();
}

/** Test-only: forget the answer held for this visit. */
export function resetAdConsent(): void {
  sessionAnswer = null;
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

export function useAdConsent(): AdConsentState {
  return useSyncExternalStore(
    subscribe,
    () => readAdConsent(),
    () => "unknown",
  );
}

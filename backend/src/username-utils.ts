import { createHash, randomInt } from "node:crypto";
import { createHttpError } from "./http-utils.js";
import { findNameProblem } from "./name-moderation.js";

export const DEFAULT_USERNAME = "Guest 0000";
/**
 * What the leaderboard treats as "no name of their own".
 *
 * resolveDefaultUsername turns it into a stable "Guest NNNN" per session, so it
 * is also the value to WRITE when a name has to be released — see
 * detachGameSessions in profile-store.ts, where the column is `not null`.
 */
export const LEGACY_DEFAULT_USERNAME = "Guest";
const USERNAME_PATTERN = /^[A-Za-z0-9]{1,10}$/;

export function createGuestUsername(): string {
  return `Guest ${String(randomInt(0, 10000)).padStart(4, "0")}`;
}

export function resolveDefaultUsername(
  value: string | null | undefined,
  stableSeed = ""
): string {
  if (value && value !== LEGACY_DEFAULT_USERNAME) {
    return value;
  }

  if (!stableSeed) {
    return DEFAULT_USERNAME;
  }

  const hash = createHash("sha256").update(stableSeed).digest("hex");
  const suffix = String(Number.parseInt(hash.slice(0, 8), 16) % 10000).padStart(
    4,
    "0"
  );
  return `Guest ${suffix}`;
}

/**
 * The name to show strangers.
 *
 * A stored name that today's rules would refuse is shown as the session's own
 * "Guest NNNN" instead. The admin review pages keep using
 * resolveDefaultUsername, because a moderator has to see what was typed.
 */
export function resolvePublicUsername(
  value: string | null | undefined,
  stableSeed = ""
): string {
  return resolveDefaultUsername(
    value && findNameProblem(value) ? null : value,
    stableSeed
  );
}

export function sanitizeUsername(value: unknown): string {
  const trimmedValue = typeof value === "string" ? value.trim() : "";

  if (!trimmedValue) {
    return createGuestUsername();
  }

  if (!USERNAME_PATTERN.test(trimmedValue)) {
    throw createHttpError(
      400,
      "Username must be 1-10 letters or numbers only."
    );
  }

  if (findNameProblem(trimmedValue)) {
    throw createHttpError(400, "Username is not allowed.");
  }

  return trimmedValue;
}

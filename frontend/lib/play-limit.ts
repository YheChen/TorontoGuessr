import { ApiError } from "@/lib/api-error";

/**
 * The backend's code for "today's games are used up".
 *
 * The backend caps how many games can start each day (backend/src/play-limit.ts)
 * so Street View stays inside Google's free monthly allowance. Starting a game,
 * starting a lobby or a lobby rematch can all be refused with it.
 */
export const PLAY_LIMIT_CODE = "PLAY_LIMIT_REACHED";

export function isPlayLimitError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === PLAY_LIMIT_CODE;
}

/** Midnight Pacific, which is always 3 a.m. in Toronto. */
const FALLBACK_RESET_TIME = "3 a.m.";

/**
 * When today's games open again, as a Toronto clock time ("3 a.m.").
 *
 * The server sends the instant: midnight Pacific, when Google's daily quota
 * resets. Pacific and Toronto change their clocks on the same dates, so in
 * practice this is 3 a.m. all year, which is also the answer when the instant
 * is missing or unreadable.
 */
export function formatPlayLimitReset(resetsAt: string | null): string {
  const date = resetsAt ? new Date(resetsAt) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return FALLBACK_RESET_TIME;
  }

  const onTheHour = date.getUTCMinutes() === 0;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    hour: "numeric",
    ...(onTheHour ? {} : { minute: "2-digit" }),
  }).format(date);
}

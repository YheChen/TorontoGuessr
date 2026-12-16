import { z } from "zod";
import { callRpc } from "./supabase.js";
import { createHttpError, type HttpError } from "./http-utils.js";

/**
 * The daily game limit: how many games may start per Pacific day, counting a
 * single-player game as one and a lobby game as one per player.
 *
 * WHY IT EXISTS. Google gives 5,000 Street View panoramas a month free and bills
 * every one after that. The frontend builds exactly one panorama and one map per
 * game (it keeps both mounted for the whole game), so capping games caps
 * panoramas.
 *
 * WHY 155. 155 games x 31 days = 4,805 panoramas, under 5,000 even in the
 * longest month, with about 200 spare for the admin review page and the odd
 * lobby page reload. A full day is also 310 loads (one map and one panorama per
 * game), under the 320 "map loads per day" quota on the Google Cloud project, so
 * players meet this explained limit before they meet a broken map.
 *
 * WHY PACIFIC DAYS. Google's daily quota resets at midnight Pacific. Counting
 * Toronto days instead would let one of Google's days overlap two of ours, and
 * take up to two days' worth of games.
 *
 * The DAILY_GAME_LIMIT environment variable overrides it: a whole number, where 0
 * stops all new games.
 */
export const DEFAULT_DAILY_GAME_LIMIT = 155;

/** Sent with the 429 so the frontend can show its own screen for it. */
export const PLAY_LIMIT_CODE = "PLAY_LIMIT_REACHED";

const PACIFIC_TIME_ZONE = "America/Los_Angeles";
const TORONTO_TIME_ZONE = "America/Toronto";

let hasWarnedAboutLimitValue = false;
let hasWarnedAboutMissingFunctions = false;

export function getDailyGameLimit(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = env.DAILY_GAME_LIMIT?.trim();
  if (!raw) {
    return DEFAULT_DAILY_GAME_LIMIT;
  }

  if (!/^\d+$/.test(raw)) {
    // The planned limit, not "no limit" and not zero: a typo should neither
    // lift the cap nor close the game.
    if (!hasWarnedAboutLimitValue) {
      hasWarnedAboutLimitValue = true;
      console.warn(
        `[play-limit] DAILY_GAME_LIMIT="${raw}" is not a whole number; using ${DEFAULT_DAILY_GAME_LIMIT}.`
      );
    }
    return DEFAULT_DAILY_GAME_LIMIT;
  }

  return Number.parseInt(raw, 10);
}

function zonedParts(
  date: Date,
  timeZone: string
): { year: number; month: number; day: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
  };
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The Pacific calendar date, as YYYY-MM-DD, that `now` falls on. */
export function getPacificDateKey(now: Date = new Date()): string {
  const { year, month, day } = zonedParts(now, PACIFIC_TIME_ZONE);
  return formatDateKey(year, month, day);
}

/**
 * The instant the next Pacific day starts: when Google's quota and this limit
 * reset.
 *
 * Midnight Pacific is 08:00 UTC in standard time and 07:00 UTC in daylight time.
 * The clocks change at 2 a.m., never at midnight, so exactly one of the two
 * candidates is midnight on the right date.
 */
export function nextPacificMidnight(now: Date = new Date()): Date {
  const today = zonedParts(now, PACIFIC_TIME_ZONE);
  // Date.UTC rolls the day over into the next month or year by itself.
  const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  const tomorrowKey = formatDateKey(
    tomorrow.getUTCFullYear(),
    tomorrow.getUTCMonth() + 1,
    tomorrow.getUTCDate()
  );

  for (const utcHour of [8, 7]) {
    const candidate = new Date(
      Date.UTC(
        tomorrow.getUTCFullYear(),
        tomorrow.getUTCMonth(),
        tomorrow.getUTCDate(),
        utcHour
      )
    );
    const local = zonedParts(candidate, PACIFIC_TIME_ZONE);
    if (
      local.hour === 0 &&
      formatDateKey(local.year, local.month, local.day) === tomorrowKey
    ) {
      return candidate;
    }
  }

  // Unreachable for real Pacific time; standard time is the safe guess.
  return new Date(
    Date.UTC(
      tomorrow.getUTCFullYear(),
      tomorrow.getUTCMonth(),
      tomorrow.getUTCDate(),
      8
    )
  );
}

/** "3 a.m.": a Toronto clock time for the players' message. */
function formatTorontoTime(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TIME_ZONE,
    hour: "numeric",
    ...(date.getUTCMinutes() === 0 ? {} : { minute: "2-digit" }),
  }).format(date);
}

/** Games counted against one Pacific day, so a failed start can give them back. */
export interface DailyGameClaim {
  day: string;
  count: number;
}

const claimRowSchema = z.object({
  allowed: z.boolean(),
  used: z.number().int(),
});

function isMissingFunctionError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /could not find the function|function .* does not exist/i.test(error.message)
  );
}

function playLimitError({
  count,
  used,
  limit,
  now,
}: {
  count: number;
  used: number;
  limit: number;
  now: Date;
}): HttpError {
  const resetsAt = nextPacificMidnight(now);
  const opensAt = `New games open at ${formatTorontoTime(resetsAt)} Toronto time.`;
  const left = Math.max(limit - used, 0);
  // A lobby is all or nothing, so it can be refused while a few games remain.
  // Saying so explains why one player could still start a game alone.
  const message =
    count > 1 && left > 0
      ? `Only ${left} ${left === 1 ? "game is" : "games are"} left today, and this lobby needs ${count}, one per player. ${opensAt}`
      : `That's all the games for today. ${opensAt}`;

  return createHttpError(429, message, {
    code: PLAY_LIMIT_CODE,
    resetsAt: resetsAt.toISOString(),
  });
}

/**
 * Counts `count` games against today's limit, or refuses with a 429 carrying
 * PLAY_LIMIT_CODE and the reset time.
 *
 * Fails closed. Until add_daily_game_limit.sql is applied every new game is
 * refused with a 503, because a limit that silently does nothing is exactly the
 * failure this exists to prevent.
 */
export async function claimDailyGames(
  count: number,
  now: Date = new Date()
): Promise<DailyGameClaim> {
  const games = Math.max(1, Math.floor(count));
  const limit = getDailyGameLimit();
  const day = getPacificDateKey(now);

  let payload: unknown;
  try {
    payload = await callRpc<unknown>("claim_daily_games", {
      p_day: day,
      p_count: games,
      p_limit: limit,
    });
  } catch (error) {
    if (isMissingFunctionError(error)) {
      if (!hasWarnedAboutMissingFunctions) {
        hasWarnedAboutMissingFunctions = true;
        console.error(
          "[play-limit] claim_daily_games is missing; run add_daily_game_limit.sql. New games are refused until then."
        );
      }
      throw createHttpError(
        503,
        "New games can't start right now. Please try again later."
      );
    }
    throw error;
  }

  // safeParse, not parse: the router answers a ZodError with 400 "Invalid
  // request payload", which would blame the player for the database's reply.
  const row = claimRowSchema.safeParse(
    Array.isArray(payload) ? payload[0] : payload
  );
  if (!row.success) {
    throw new Error("claim_daily_games returned an unexpected result.");
  }
  if (row.data.allowed) {
    return { day, count: games };
  }

  throw playLimitError({ count: games, used: row.data.used, limit, now });
}

/**
 * Gives back games claimed for a start that then failed.
 *
 * Best effort, and never throws: it runs while another error is already on its
 * way to the player, and failing to give a game back only makes the limit
 * slightly stricter for the rest of the day.
 */
export async function releaseDailyGames(claim: DailyGameClaim): Promise<void> {
  try {
    await callRpc<unknown>("release_daily_games", {
      p_day: claim.day,
      p_count: claim.count,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[play-limit] could not give back ${claim.count} game(s) for ${claim.day}: ${message}`
    );
  }
}

/** Claims `count` games, runs `start`, and gives them back if `start` throws. */
export async function withDailyGames<T>(
  count: number,
  start: () => Promise<T>
): Promise<T> {
  const claim = await claimDailyGames(count);
  try {
    return await start();
  } catch (error) {
    await releaseDailyGames(claim);
    throw error;
  }
}

/** Reset the once-only warnings. Test-only. */
export function resetPlayLimitWarnings(): void {
  hasWarnedAboutLimitValue = false;
  hasWarnedAboutMissingFunctions = false;
}

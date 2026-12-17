import { z } from "zod";
import { createHttpError } from "./http-utils.js";
import {
  callRpc,
  countRows,
  selectRows,
  updateSingleRow,
  type Filters,
} from "./supabase.js";
import { resolveDefaultUsername } from "./username-utils.js";

/**
 * Leaderboard holds: keeping implausible runs of top scores off the public
 * boards.
 *
 * WHY. Street View is rendered by Google's widget in the browser, and that
 * widget gives the panorama's position away (its own Google logo links to the
 * coordinates), so no change to this API can stop a player from looking up an
 * answer. In October 2026 that turned into a farm: a few players posting perfect
 * games all day, one of them under a new name for nearly every game, until
 * almost a third of October's finished games were perfect, against about 2% in
 * the months before.
 *
 * WHAT THIS DOES. When a game finishes with a top score, the database checks
 * whether the same player already has `allowed` top scores in the previous 24
 * hours, and if so marks the game held. A held game finishes normally and its
 * player sees it as usual (in their result screen and their history); the public
 * boards just leave it out, so a farmer is not told to change tactics. An admin
 * can release a held game, or hold one by hand.
 *
 * "The same player" is the account, or the day's IP key, or the day's browser
 * key (player-key.ts). Any one is enough, so opening a fresh browser for every
 * game or switching networks between games does not shake it off.
 *
 * WHAT IT DOES NOT DO. A player posting one or two top scores a day still gets
 * them through; with the board showing one row per player that is one row, not
 * dozens. Two people sharing an IP (a campus network) count as one player for
 * this rule, so a second strong player there can have a third top score of the
 * day held until an admin releases it.
 *
 * Configured with LEADERBOARD_HOLD_MIN_SCORE (what counts as a top score,
 * default 24,500, which is 4,900 a round) and LEADERBOARD_HOLD_ALLOWED (top
 * scores a player may post in 24 hours before more are held, default 2, or
 * "off" to hold nothing automatically).
 */

export const DEFAULT_HOLD_MIN_SCORE = 24_500;
export const DEFAULT_HOLD_ALLOWED = 2;
export const HOLD_WINDOW_HOURS = 24;
/** A whole game: five rounds at 5,000. */
const MAX_TOTAL_SCORE = 25_000;

export const BOARD_STATUSES = ["eligible", "held", "released"] as const;
export type BoardStatus = (typeof BOARD_STATUSES)[number];

export interface HoldRule {
  /** A finished game at or above this is a top score. */
  minScore: number;
  /** Top scores a player may already have in the window before the next is held. */
  allowed: number;
  windowHours: number;
}

const GAME_SESSIONS_TABLE = "game_sessions";

let hasWarnedAboutMinScore = false;
let hasWarnedAboutAllowed = false;
let hasWarnedAboutMissingFunction = false;
let holdFunctionAvailable = true;

function readWholeNumber(raw: string | undefined): number | null {
  const value = raw?.trim();
  if (!value || !/^\d+$/.test(value)) {
    return null;
  }
  return Number.parseInt(value, 10);
}

/** The score at which a finished game counts as a top score. */
export function getHoldMinScore(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = env.LEADERBOARD_HOLD_MIN_SCORE?.trim();
  if (!raw) {
    return DEFAULT_HOLD_MIN_SCORE;
  }

  const value = readWholeNumber(raw);
  // Zero would make every game a top score, so it is refused along with the
  // nonsense, and so is anything above a perfect game, which nothing reaches.
  if (value === null || value < 1 || value > MAX_TOTAL_SCORE) {
    if (!hasWarnedAboutMinScore) {
      hasWarnedAboutMinScore = true;
      console.warn(
        `[leaderboard-holds] LEADERBOARD_HOLD_MIN_SCORE="${raw}" is not a score from 1 to ${MAX_TOTAL_SCORE}; using ${DEFAULT_HOLD_MIN_SCORE}.`
      );
    }
    return DEFAULT_HOLD_MIN_SCORE;
  }
  return value;
}

/**
 * The automatic hold rule, or null when it is switched off.
 *
 * A value that cannot be read falls back to the default, never to "off": a typo
 * should not quietly let the farm back onto the boards.
 */
export function getHoldRule(
  env: Record<string, string | undefined> = process.env
): HoldRule | null {
  const raw = env.LEADERBOARD_HOLD_ALLOWED?.trim();
  if (raw && raw.toLowerCase() === "off") {
    return null;
  }

  let allowed = DEFAULT_HOLD_ALLOWED;
  if (raw) {
    const value = readWholeNumber(raw);
    if (value === null) {
      if (!hasWarnedAboutAllowed) {
        hasWarnedAboutAllowed = true;
        console.warn(
          `[leaderboard-holds] LEADERBOARD_HOLD_ALLOWED="${raw}" is not a whole number or "off"; using ${DEFAULT_HOLD_ALLOWED}.`
        );
      }
    } else {
      allowed = value;
    }
  }

  return {
    minScore: getHoldMinScore(env),
    allowed,
    windowHours: HOLD_WINDOW_HOURS,
  };
}

function isMissingFunctionError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /could not find the function|function .* does not exist/i.test(error.message)
  );
}

function isMissingColumnError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /column .* does not exist|could not find the '.*' column/i.test(error.message)
  );
}

const boardStatusSchema = z.enum(BOARD_STATUSES);

/**
 * Hold a just-finished game if it is one top score too many for its player, and
 * report its board status afterwards (null when nothing was checked).
 *
 * Called only by the request that finished the game, and after the game has
 * been filed under the player's account, so the account counts as one of the
 * ways to recognise them. Skips the database entirely below the top-score line,
 * so an ordinary game costs nothing extra.
 *
 * Must never throw, for the same reason attribution must not: a scored guess is
 * the product and this is bookkeeping. On any failure the game stays on the
 * boards, which is how every game behaved before this existed.
 */
export async function holdIfRepeatTopScore(
  sessionId: string,
  totalScore: number
): Promise<BoardStatus | null> {
  const rule = getHoldRule();
  if (!rule || !holdFunctionAvailable || totalScore < rule.minScore) {
    return null;
  }

  try {
    const payload = await callRpc<unknown>("hold_repeat_top_score", {
      p_session_id: sessionId,
      p_min_score: rule.minScore,
      p_allowed: rule.allowed,
      p_window_hours: rule.windowHours,
    });
    const status = boardStatusSchema.safeParse(payload);
    return status.success ? status.data : null;
  } catch (error) {
    if (isMissingFunctionError(error)) {
      holdFunctionAvailable = false;
      if (!hasWarnedAboutMissingFunction) {
        hasWarnedAboutMissingFunction = true;
        console.warn(
          "[leaderboard-holds] hold_repeat_top_score is missing; run add_leaderboard_holds.sql. No game is held until then."
        );
      }
      return null;
    }

    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[leaderboard-holds] could not check session ${sessionId} for a hold, leaving it on the boards: ${message}`
    );
    return null;
  }
}

/* ---------------------------------------------------------------- admin -- */

export const HOLD_LIST_VIEWS = ["held", "top"] as const;
export type HoldListView = (typeof HOLD_LIST_VIEWS)[number];
export const HOLD_ACTIONS = ["hold", "release"] as const;
export type HoldAction = (typeof HOLD_ACTIONS)[number];

interface HoldRecord {
  id: string;
  username: string | null;
  total_score: number;
  mode: string | null;
  created_at: string;
  completed_at: string | null;
  user_id: string | null;
  board_status: BoardStatus;
  held_reason: string | null;
  ip_key: string | null;
  client_key: string | null;
}

const HOLD_COLUMNS =
  "id,username,total_score,mode,created_at,completed_at,user_id,board_status,held_reason,ip_key,client_key";

/**
 * Enough of a key to tell one day's player from another at a glance, and no
 * more. The keys are already keyed hashes, so this is about keeping the admin
 * page readable rather than about secrecy.
 */
const KEY_PREFIX_LENGTH = 6;

export interface HoldEntry {
  id: string;
  /** The name typed for the game, or its default guest name. */
  username: string;
  /** The account's current display name, when an account played it. */
  accountName: string | null;
  userId: string | null;
  totalScore: number;
  mode: string;
  startedAt: string;
  completedAt: string | null;
  /** Start to finish, all five rounds and the results screens between them. */
  durationSeconds: number | null;
  boardStatus: BoardStatus;
  heldReason: string | null;
  ipGroup: string | null;
  browserGroup: string | null;
}

function migrationMissing(): Error {
  return createHttpError(
    503,
    "Leaderboard holds are not set up yet. Apply backend/supabase/add_leaderboard_holds.sql."
  );
}

async function loadAccountNames(
  userIds: readonly string[]
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = [...new Set(userIds)];
  if (unique.length === 0) {
    return names;
  }

  try {
    const profiles = await selectRows<{
      user_id: string;
      display_name: string | null;
    }>("profiles", {
      columns: "user_id,display_name",
      filters: { user_id: { op: "in", value: unique } },
      limit: unique.length,
    });
    for (const profile of profiles) {
      const name = profile.display_name?.trim();
      if (name) {
        names.set(profile.user_id, name);
      }
    }
  } catch (error) {
    // The list is still useful without account names.
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[leaderboard-holds] could not load account names: ${message}`);
  }
  return names;
}

function toHoldEntry(
  record: HoldRecord,
  accountNames: ReadonlyMap<string, string>
): HoldEntry {
  const started = Date.parse(record.created_at);
  const finished = record.completed_at ? Date.parse(record.completed_at) : NaN;
  const duration =
    Number.isFinite(started) && Number.isFinite(finished)
      ? Math.max(0, Math.round((finished - started) / 1000))
      : null;

  return {
    id: record.id,
    username: resolveDefaultUsername(record.username, record.id),
    accountName: record.user_id ? (accountNames.get(record.user_id) ?? null) : null,
    userId: record.user_id,
    totalScore: record.total_score,
    mode: record.mode ?? "classic",
    startedAt: record.created_at,
    completedAt: record.completed_at,
    durationSeconds: duration,
    boardStatus: record.board_status,
    heldReason: record.held_reason,
    ipGroup: record.ip_key?.slice(0, KEY_PREFIX_LENGTH) ?? null,
    browserGroup: record.client_key?.slice(0, KEY_PREFIX_LENGTH) ?? null,
  };
}

/**
 * One page of games for the admin to review, newest first.
 *
 * "held": every held game, whatever its score, so the October backfill (which
 * holds a farmer's lower scores too) can be audited. "top": every finished top
 * score in any status, which is where a game the rule let through shows up.
 */
export async function listLeaderboardHolds({
  view,
  page,
  limit = 50,
}: {
  view: HoldListView;
  page: number;
  limit?: number;
}) {
  const minScore = getHoldMinScore();
  const filters: Filters = { status: "finished" };
  if (view === "held") {
    filters.board_status = "held";
  } else {
    filters.total_score = { op: "gte", value: minScore };
  }

  let records: HoldRecord[];
  let total: number;
  try {
    [records, total] = await Promise.all([
      selectRows<HoldRecord>(GAME_SESSIONS_TABLE, {
        columns: HOLD_COLUMNS,
        filters,
        order: "completed_at.desc,id.asc",
        limit,
        offset: (page - 1) * limit,
      }),
      countRows(GAME_SESSIONS_TABLE, { filters }),
    ]);
  } catch (error) {
    if (isMissingColumnError(error)) {
      throw migrationMissing();
    }
    throw error;
  }

  const accountNames = await loadAccountNames(
    records
      .map((record) => record.user_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0)
  );
  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

  return {
    view,
    minScore,
    rule: getHoldRule(),
    entries: records.map((record) => toHoldEntry(record, accountNames)),
    total,
    page,
    limit,
    totalPages,
    hasPreviousPage: page > 1,
    hasNextPage: page < totalPages,
  };
}

/**
 * Hold a finished game by hand, or release a held one.
 *
 * Release marks the game "released" rather than "eligible", so the record of an
 * admin having looked at it survives, and so does the reason it was held.
 */
export async function setLeaderboardHold(
  sessionId: string,
  action: HoldAction
): Promise<HoldEntry> {
  const values =
    action === "hold"
      ? { board_status: "held", held_reason: "admin" }
      : { board_status: "released" };

  let record: HoldRecord | null;
  try {
    record = await updateSingleRow<HoldRecord>(GAME_SESSIONS_TABLE, values, {
      filters: { id: sessionId, status: "finished" },
      columns: HOLD_COLUMNS,
    });
  } catch (error) {
    if (isMissingColumnError(error)) {
      throw migrationMissing();
    }
    throw error;
  }

  if (!record) {
    throw createHttpError(404, "There is no finished game with that id.");
  }

  const accountNames = await loadAccountNames(
    record.user_id ? [record.user_id] : []
  );
  return toHoldEntry(record, accountNames);
}

/** Reset the once-only warnings and the missing-function latch. Test-only. */
export function resetLeaderboardHoldState(): void {
  hasWarnedAboutMinScore = false;
  hasWarnedAboutAllowed = false;
  hasWarnedAboutMissingFunction = false;
  holdFunctionAvailable = true;
}

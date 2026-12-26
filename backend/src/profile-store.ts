import {
  deleteAuthUser,
  deleteRows,
  insertRow,
  selectRows,
  selectSingleRow,
  updateRows,
  updateSingleRow,
} from "./supabase.js";
import { createHttpError } from "./http-utils.js";
import { validateDisplayName } from "./display-name.js";
import { LEGACY_DEFAULT_USERNAME } from "./username-utils.js";
import { daysBetweenKeys, torontoDateKey } from "./date-toronto.js";
import { computeStreak, type StreakSummary } from "./streak-service.js";
import type { AuthUser } from "./auth.js";
import type { GameSessionRecord } from "./types.js";

const PROFILES_TABLE = "profiles";
const PROFILE_COLUMNS =
  "user_id,display_name,is_anonymous,current_streak,best_streak,last_played_date,created_at,updated_at";

export interface ProfileRecord {
  user_id: string;
  display_name: string | null;
  is_anonymous: boolean;
  current_streak: number;
  best_streak: number;
  last_played_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  userId: string;
  displayName: string | null;
  isAnonymous: boolean;
  currentStreak: number;
  bestStreak: number;
  lastPlayedDate: string | null;
}

// Flips to false when the profiles table is missing (migration not applied).
// Account features then report as unavailable and nothing else changes.
let profilesTableAvailable = true;
let hasWarnedAboutMissingTable = false;

function isMissingTableError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /relation .* does not exist|could not find the table|does not exist in the schema/i.test(
      error.message
    )
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    /duplicate key|unique constraint|already exists/i.test(error.message)
  );
}

/**
 * profiles.user_id references auth.users, so this is what a write on behalf of a
 * destroyed identity looks like.
 *
 * Reachable with a perfectly valid token: tokens are verified by signature and
 * never looked up, so an access token minted before a deletion keeps passing
 * auth for up to an hour afterwards. purge_stale_anonymous_users() and a
 * deletion that failed midway leave the same state.
 */
function isForeignKeyViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    /violates foreign key constraint|foreign key constraint/i.test(error.message)
  );
}

function unavailableError(): Error {
  return createHttpError(
    503,
    "Accounts are not available yet. Please try again later."
  );
}

function markTableMissing(): never {
  profilesTableAvailable = false;
  if (!hasWarnedAboutMissingTable) {
    hasWarnedAboutMissingTable = true;
    console.warn(
      "[profile-store] profiles table missing; run add_user_accounts.sql. Accounts are disabled until then."
    );
  }
  throw unavailableError();
}

async function guarded<T>(operation: () => Promise<T>): Promise<T> {
  if (!profilesTableAvailable) {
    throw unavailableError();
  }
  try {
    return await operation();
  } catch (error) {
    if (isMissingTableError(error)) {
      markTableMissing();
    }
    throw error;
  }
}

/**
 * The stored current streak as it should be read TODAY.
 *
 * A stored run goes stale on its own, with no write: a player on a 3 day streak
 * who then misses two days still has current_streak = 3 in the row, because
 * nothing happens when somebody does not play. Clamping on read is why that never
 * shows as a live 3, and it costs nothing, where a nightly job to correct every
 * row would cost a nightly job.
 *
 * Yesterday still counts, the same rule computeStreak and the client's
 * displayedStreak use: the player has the rest of today to continue.
 */
function liveStreak(
  storedStreak: number,
  lastPlayedDate: string | null,
  todayKey: string
): number {
  if (!lastPlayedDate) {
    return 0;
  }
  const gap = daysBetweenKeys(lastPlayedDate, todayKey);
  if (gap === null || gap > 1) {
    return 0;
  }
  return storedStreak;
}

function mapProfile(
  record: ProfileRecord,
  todayKey: string = torontoDateKey()
): Profile {
  return {
    userId: record.user_id,
    displayName: record.display_name,
    isAnonymous: record.is_anonymous,
    currentStreak: liveStreak(
      record.current_streak ?? 0,
      record.last_played_date,
      todayKey
    ),
    bestStreak: record.best_streak ?? 0,
    lastPlayedDate: record.last_played_date,
  };
}

/**
 * The caller's profile, created on first sight.
 *
 * Created lazily rather than by a database trigger on auth.users, so the row
 * only exists for users who actually reach the app.
 */
export async function getOrCreateProfile(user: AuthUser): Promise<Profile> {
  const existing = await guarded(() =>
    selectSingleRow<ProfileRecord>(PROFILES_TABLE, {
      columns: PROFILE_COLUMNS,
      filters: { user_id: user.userId },
    })
  );

  if (existing) {
    // Keep the mirrored flag honest when an anonymous account is upgraded.
    if (existing.is_anonymous !== user.isAnonymous) {
      const updated = await guarded(() =>
        updateSingleRow<ProfileRecord>(
          PROFILES_TABLE,
          { is_anonymous: user.isAnonymous },
          { filters: { user_id: user.userId }, columns: PROFILE_COLUMNS }
        )
      );
      return mapProfile(updated ?? existing);
    }
    return mapProfile(existing);
  }

  try {
    const created = await guarded(() =>
      insertRow<ProfileRecord>(
        PROFILES_TABLE,
        { user_id: user.userId, is_anonymous: user.isAnonymous },
        { columns: PROFILE_COLUMNS }
      )
    );
    return mapProfile(created);
  } catch (error) {
    // Two concurrent first requests can both try to insert; the loser just
    // reads the winner's row.
    if (isUniqueViolation(error)) {
      const row = await guarded(() =>
        selectSingleRow<ProfileRecord>(PROFILES_TABLE, {
          columns: PROFILE_COLUMNS,
          filters: { user_id: user.userId },
        })
      );
      if (row) {
        return mapProfile(row);
      }
    }
    // The identity behind this token is gone, so the foreign key is doing its
    // job: it is what stops a deleted account from being resurrected as a blank
    // profile by whichever device still holds an unexpired token. That is an
    // authentication failure, not a server fault, so it is reported as the 401
    // the clients already handle by signing out — and the raw constraint name
    // stays out of the response.
    if (isForeignKeyViolation(error)) {
      throw createHttpError(401, "This account no longer exists. Sign in again.");
    }
    throw error;
  }
}

/**
 * Claim a display name.
 *
 * Uniqueness is decided by the database's case-insensitive index rather than a
 * read-then-write check here, so two people claiming the same name at the same
 * moment cannot both succeed.
 */
export async function setDisplayName(
  user: AuthUser,
  requested: unknown
): Promise<Profile> {
  const validated = validateDisplayName(requested);
  if (!validated.ok) {
    throw createHttpError(400, validated.reason);
  }

  await getOrCreateProfile(user);

  try {
    const updated = await guarded(() =>
      updateSingleRow<ProfileRecord>(
        PROFILES_TABLE,
        { display_name: validated.value },
        { filters: { user_id: user.userId }, columns: PROFILE_COLUMNS }
      )
    );
    if (!updated) {
      throw createHttpError(404, "Profile not found.");
    }
    return mapProfile(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createHttpError(409, "That name is already taken.");
    }
    throw error;
  }
}

const GAME_SESSIONS_TABLE = "game_sessions";
/**
 * How many finished games back the streak is derived from.
 *
 * Ordered newest first, so the current run is always complete no matter how many
 * games the player has: the run has to reach yesterday to count, and 1000 games
 * cover far more than the days that could span. `best` is what a very heavy
 * player could see understated, since a run older than this window is invisible
 * here, and that is the tradeoff for one bounded query instead of paging through
 * a whole history on every finished game.
 *
 * Also PostgREST's own hard response cap, so asking for more would silently
 * return this many anyway.
 */
const STREAK_WINDOW_GAMES = 1000;

/** Flips to false when game_sessions.user_id is missing (migration not applied). */
let attributionAvailable = true;
let hasWarnedAboutAttribution = false;

function isMissingColumnError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /column .* does not exist|could not find the '.*' column/i.test(
      error.message
    )
  );
}

/**
 * Latch attribution off after the column turns out to be missing.
 *
 * Shared by every caller that touches game_sessions.user_id, so the warning is
 * emitted once per instance no matter which of them hit it first.
 */
function markAttributionMissing(): void {
  attributionAvailable = false;
  if (!hasWarnedAboutAttribution) {
    hasWarnedAboutAttribution = true;
    console.warn(
      "[profile-store] game_sessions.user_id missing; run link_game_sessions_to_accounts.sql. Games cannot be attributed to accounts until then."
    );
  }
}

/** The Toronto days this account finished a game on, newest first. */
async function playedDateKeys(userId: string): Promise<string[] | null> {
  if (!attributionAvailable) {
    return null;
  }

  try {
    const rows = await selectRows<Pick<GameSessionRecord, "completed_at">>(
      GAME_SESSIONS_TABLE,
      {
        columns: "completed_at",
        filters: { user_id: userId, status: "finished" },
        order: "completed_at.desc",
        limit: STREAK_WINDOW_GAMES,
      }
    );

    return rows
      .map((row) => row.completed_at)
      .filter((value): value is string => typeof value === "string")
      .map((value) => torontoDateKey(value));
  } catch (error) {
    if (!isMissingColumnError(error)) {
      throw error;
    }
    markAttributionMissing();
    return null;
  }
}

/**
 * Recompute this account's streak from its finished games and store the result.
 *
 * Called from the guess that finishes a game, which is the only moment the answer
 * can change, so /me stays a single read. Returns the summary it wrote, or null
 * when it could not derive one.
 *
 * NEVER THROWS. Its caller is the scored-guess path, where a streak is
 * bookkeeping and the score is the product. A failure here that surfaced as a 500
 * would lose a player their round to protect a decoration.
 *
 * `best` only ever moves up. The window above cannot see a run that has scrolled
 * out of it, and a stored best imported from a device (importStreakBest) is not
 * derivable at all, so overwriting with the derived value would silently erase
 * both.
 */
export async function syncStreak(userId: string): Promise<StreakSummary | null> {
  try {
    const keys = await playedDateKeys(userId);
    if (keys === null) {
      return null;
    }

    const derived = computeStreak(keys);
    const existing = await guarded(() =>
      selectSingleRow<ProfileRecord>(PROFILES_TABLE, {
        columns: PROFILE_COLUMNS,
        filters: { user_id: userId },
      })
    );

    // No profile row yet: the account has never called /me, so there is nothing
    // to update. getOrCreateProfile will derive it on first sight instead.
    if (!existing) {
      return derived;
    }

    const next: StreakSummary = {
      current: derived.current,
      best: Math.max(derived.best, existing.best_streak ?? 0),
      lastPlayedDate: derived.lastPlayedDate,
    };

    if (
      existing.current_streak === next.current &&
      existing.best_streak === next.best &&
      existing.last_played_date === next.lastPlayedDate
    ) {
      return next;
    }

    await guarded(() =>
      updateSingleRow<ProfileRecord>(
        PROFILES_TABLE,
        {
          current_streak: next.current,
          best_streak: next.best,
          last_played_date: next.lastPlayedDate,
        },
        { filters: { user_id: userId }, columns: PROFILE_COLUMNS }
      )
    );

    return next;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[profile-store] could not sync the streak for ${userId}: ${message}`
    );
    return null;
  }
}

/**
 * Carry a streak earned before the account existed onto the account.
 *
 * The one number that cannot be derived. Sign-in is deferred to the summary
 * screen, so a player can arrive with a genuine 30 day run in localStorage and
 * not one attributed game to show for it. Refusing to accept it would make
 * creating an account cost them their streak, which is the opposite of what the
 * card offers.
 *
 * So this trusts the client, within limits. It only ever raises `best`, never
 * `current`, and it clamps to the number of days the game has existed, because a
 * streak longer than that is not a streak, it is a typo or a forgery. `current`
 * stays derived and therefore unforgeable, which matters because that is the
 * number the UI shows most.
 */
export async function importStreakBest(
  user: AuthUser,
  requestedBest: number,
  { launchDateKey = LAUNCH_DATE_KEY, todayKey = torontoDateKey() } = {}
): Promise<Profile> {
  const profile = await getOrCreateProfile(user);

  const maxPossible = maxStreakDays(launchDateKey, todayKey);
  const claimed = Math.floor(requestedBest);
  const bounded = Number.isFinite(claimed)
    ? Math.min(Math.max(claimed, 0), maxPossible)
    : 0;

  if (bounded <= profile.bestStreak) {
    return profile;
  }

  const updated = await guarded(() =>
    updateSingleRow<ProfileRecord>(
      PROFILES_TABLE,
      { best_streak: bounded },
      { filters: { user_id: user.userId }, columns: PROFILE_COLUMNS }
    )
  );

  return updated ? mapProfile(updated) : profile;
}

/** The day the game opened. Nothing can have a streak that predates it. */
const LAUNCH_DATE_KEY = "2026-04-01";

function maxStreakDays(launchDateKey: string, todayKey: string): number {
  const span = daysBetweenKeys(launchDateKey, todayKey);
  return span === null || span < 0 ? 1 : span + 1;
}

/** One finished game, as the account's history page shows it. */
export interface GameHistoryEntry {
  sessionId: string;
  totalScore: number;
  roundsPlayed: number;
  completedAt: string | null;
  mode: string;
}

/**
 * This account's finished games, newest first.
 *
 * A player's FIRST game is never here, and that is structural rather than a bug:
 * sign-in is offered on the summary screen, so the account does not exist while
 * the game that led to it is being attributed. The page says so instead of
 * looking like it lost something.
 */
export async function getGameHistory(
  userId: string,
  { limit = 20, page = 1 }: { limit?: number; page?: number } = {}
): Promise<{ entries: GameHistoryEntry[]; hasNextPage: boolean }> {
  if (!attributionAvailable) {
    return { entries: [], hasNextPage: false };
  }

  // One extra row rather than a count query: all the page needs to know is
  // whether there is more, and a count doubles the round trips to say so.
  const rows = await selectRows<
    Pick<
      GameSessionRecord,
      "id" | "total_score" | "rounds_played" | "completed_at" | "mode"
    >
  >(GAME_SESSIONS_TABLE, {
    columns: "id,total_score,rounds_played,completed_at,mode",
    filters: { user_id: userId, status: "finished" },
    order: "completed_at.desc",
    limit: limit + 1,
    offset: (page - 1) * limit,
  });

  return {
    entries: rows.slice(0, limit).map((row) => ({
      sessionId: row.id,
      totalScore: row.total_score,
      roundsPlayed: row.rounds_played ?? 0,
      completedAt: row.completed_at,
      mode: row.mode ?? "classic",
    })),
    hasNextPage: rows.length > limit,
  };
}

/** Hash columns on game_sessions that may not have been migrated yet. */
const OPTIONAL_PLAYER_KEYS = ["ip_key", "client_key", "daily_key"] as const;

/**
 * Unattribute this account's games without deleting them.
 *
 * BOTH names go, not just the link. game_sessions.username is a snapshot of
 * free text the player typed on the summary screen, and in practice that is
 * often a real first name. Leaving it behind makes the deletion actively
 * counterproductive: while the account exists, getLeaderboard prefers
 * profiles.display_name, so dropping only user_id would delete the override and
 * REVEAL the older typed handle on every game the player ever finished, forever.
 *
 * LEGACY_DEFAULT_USERNAME rather than null, because the column is `not null`.
 * resolveDefaultUsername maps exactly that value to a deterministic "Guest NNNN"
 * derived from the session id, which is the shape the board already renders for
 * guests, so the rows keep their scores and their place and no client changes.
 *
 * The keyed hashes go too. ip_key and client_key exist to recognise one player's
 * run of games (add_leaderboard_holds.sql) and daily_key to recognise their
 * daily attempt, so leaving them would keep a deleted player's games tied to
 * each other. Releasing daily_key gives nobody a second attempt: a new account
 * already gets a different key.
 *
 * Tolerates columns being absent for the same reason playedDateKeys does: each
 * comes from its own migration, and an account is still deletable on a database
 * where games were never attributable in the first place. PostgREST refuses the
 * whole update over one unknown column, so a missing hash column is dropped and
 * the update retried, rather than letting it block the release of the name.
 */
async function detachGameSessions(userId: string): Promise<void> {
  if (!attributionAvailable) {
    return;
  }

  const patch: Record<string, null | string> = {
    user_id: null,
    username: LEGACY_DEFAULT_USERNAME,
    ip_key: null,
    client_key: null,
    daily_key: null,
  };

  for (;;) {
    try {
      // `id` only: the update covers every game the account has played and the
      // rows come back whether or not they are wanted, so keep the payload small.
      await updateRows<Pick<GameSessionRecord, "id">>(
        GAME_SESSIONS_TABLE,
        patch,
        { columns: "id", filters: { user_id: userId } }
      );
      return;
    } catch (error) {
      if (!isMissingColumnError(error)) {
        throw error;
      }
      const message = (error as Error).message;
      const missing = OPTIONAL_PLAYER_KEYS.find(
        (column) => column in patch && message.includes(column)
      );
      if (!missing) {
        markAttributionMissing();
        return;
      }
      delete patch[missing];
    }
  }
}

/**
 * Delete an account: its games are released, its profile is removed, and its
 * identity is destroyed.
 *
 * Required, not a nicety. App Store Review Guideline 5.1.1(v) makes account
 * deletion mandatory for any app that can create an account, so the mobile app
 * cannot be submitted without this.
 *
 * The order is the design, and the REVERSIBILITY of each step is what fixes it:
 *
 *  1. The profile row goes first. It is the only table holding anything
 *     personal — display_name, the streaks, last_played_date — and it is also
 *     the one step that can refuse the whole operation, because guarded() is
 *     what answers 503 on a database where add_user_accounts.sql was never
 *     applied (and latches that answer for the life of the instance). Putting
 *     it first is deliberate: a deletion that cannot proceed then costs the
 *     player nothing. Do not swap these two. Detaching first unattributes every
 *     game they ever played and THEN answers "not available yet, try again" —
 *     with nothing recording which rows were nulled, so no way back.
 *  2. The games are DETACHED and their typed handle released, never deleted. A
 *     leaderboard row is a public record of a game that was really played, and
 *     the product already publishes unattributed games as "Guest NNNN", so this
 *     lands them in a shape the app already renders. Deleting them instead would
 *     rewrite the leaderboard and the historical stats, which is not what a
 *     player asking to delete their account asked for.
 *  3. The identity goes. THIS is the step that makes it a deletion. The client
 *     still holds an unexpired access token, and this backend verifies tokens
 *     by signature rather than by looking the user up, so without it the very
 *     next GET /me passes auth, calls getOrCreateProfile, and lazily writes a
 *     fresh blank row. The account would have been RESET, not deleted, which
 *     does not satisfy 5.1.1(v).
 *
 * The schema happens to agree — game_sessions.user_id is ON DELETE SET NULL and
 * profiles cascades from auth.users — but steps 1 and 2 are still made
 * explicitly rather than left to the constraints, so the outcome is the same on
 * a database whose migrations landed differently, a future migration cannot
 * quietly turn deletion into a leaderboard rewrite, and the constraint cannot
 * release the row without also releasing the name (step 2 does both, ON DELETE
 * SET NULL only touches user_id).
 *
 * IDEMPOTENT, which is also the recovery path for a step that fails midway:
 * every step tolerates the row or the identity already being gone, and the
 * identity survives any earlier failure, so the client can simply retry.
 */
export async function deleteAccount(user: AuthUser): Promise<void> {
  await guarded(() =>
    deleteRows<Pick<ProfileRecord, "user_id">>(PROFILES_TABLE, {
      columns: "user_id",
      filters: { user_id: user.userId },
    })
  );

  await detachGameSessions(user.userId);

  await deleteAuthUser(user.userId);
}

/** Reset cached availability. Test-only. */
export function resetProfileStoreState(): void {
  profilesTableAvailable = true;
  hasWarnedAboutMissingTable = false;
  attributionAvailable = true;
  hasWarnedAboutAttribution = false;
}

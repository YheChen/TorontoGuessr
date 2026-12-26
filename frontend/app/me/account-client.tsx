"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Info, UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteAccount } from "@/components/delete-account";
import { PlayButton } from "@/components/site/play-button";
import { StatCard } from "@/components/site/stat-card";
import { EmptyState, ErrorCard, LoadingScreen } from "@/components/site/states";
import { fetchGameHistory, fetchProfile, importStreakBest } from "@/lib/api";
import { getSession, isAuthConfigured } from "@/lib/auth-client";
import { formatDay } from "@/lib/date-toronto";
import { readStreak } from "@/lib/streak";
import { cn } from "@/lib/utils";
import type { GameHistoryEntry, Profile } from "@/lib/types";

const PAGE_SIZE = 20;

const MODE_LABELS: Record<string, string> = {
  classic: "Classic",
  daily: "Daily",
  challenge: "Challenge",
};

function modeLabel(mode: string): string {
  return MODE_LABELS[mode] ?? "Classic";
}

/** "Jul 31" for a completion timestamp, in Toronto's calendar. */
function completedLabel(completedAt: string | null): string {
  if (!completedAt) {
    return "Unknown date";
  }
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(completedAt));
  return formatDay(key);
}

export function AccountClient() {
  const [checked, setChecked] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [entries, setEntries] = useState<GameHistoryEntry[]>([]);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const session = await getSession();
    setSignedIn(session !== null);
    setChecked(true);
    if (!session) {
      setIsLoading(false);
      return;
    }

    try {
      // A streak earned before this account existed lives only in this browser,
      // and the server cannot derive it: the games that built it were never
      // attributed. Offer it once per visit, before reading the profile, so the
      // number shown already includes it. importStreakBest only ever raises the
      // stored best, so repeating this is harmless.
      const local = readStreak();
      if (local.best > 0) {
        try {
          await importStreakBest(local.best);
        } catch {
          // A refused import must not cost anyone their history page.
        }
      }

      const [{ profile: loaded }, history] = await Promise.all([
        fetchProfile(),
        fetchGameHistory({ page, limit: PAGE_SIZE }),
      ]);
      setProfile(loaded);
      setEntries(history.entries);
      setHasNextPage(history.hasNextPage);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not load your account."
      );
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (!isAuthConfigured) {
    return (
      <section className="container max-w-5xl py-10 sm:py-14">
        <EmptyState
          icon={UserIcon}
          title="Accounts unavailable"
          description="You can still play as a guest."
          action={
            <PlayButton href="/game">
              Play a game
            </PlayButton>
          }
        />
      </section>
    );
  }

  if (deleted) {
    return (
      <section role="status" className="container max-w-5xl py-10 sm:py-14">
        <EmptyState
          icon={Check}
          title="Your account has been deleted"
          description="Your email, name and streaks are gone, and your past games no longer carry your name."
          action={<PlayButton href="/game">Play as a guest</PlayButton>}
        />
      </section>
    );
  }

  if (checked && !signedIn) {
    return (
      <section className="container max-w-5xl py-10 sm:py-14">
        <EmptyState
          icon={UserIcon}
          title="You are not signed in"
          description="Sign in above to see your history, or finish a game and save your progress."
          action={
            <PlayButton href="/game">
              Play a game
            </PlayButton>
          }
        />
      </section>
    );
  }

  const bestGame = entries.reduce<GameHistoryEntry | null>(
    (best, entry) => (entry.totalScore > (best?.totalScore ?? -1) ? entry : best),
    null
  );

  return (
    <section className="container max-w-5xl py-10 sm:py-14">
      <div>
        <h1 className="font-display wrap-anywhere text-4xl font-bold tracking-tight sm:text-5xl">
          {profile?.displayName ?? "Your account"}
        </h1>
        <p className="mt-3 max-w-xl text-pretty text-muted-foreground">
          Your game history and streaks use Toronto time.
        </p>
      </div>

      <div className="mt-8">
        {isLoading && (
          <LoadingScreen
            title="Loading your account…"
            description="Fetching your streak and recent games."
          />
        )}

        {!isLoading && errorMessage && (
          <ErrorCard
            title="Could not load your account"
            message={errorMessage}
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        )}

        {!isLoading && !errorMessage && (
          <>
            <dl className="grid divide-y border-y sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:py-5">
              <StatCard
                label="Current streak"
                value={profile?.currentStreak ?? 0}
                suffix={profile?.currentStreak === 1 ? " day" : " days"}
              />
              <StatCard
                label="Best streak"
                value={profile?.bestStreak ?? 0}
                suffix={profile?.bestStreak === 1 ? " day" : " days"}
              />
              <StatCard
                label="Best score on this page"
                value={bestGame?.totalScore ?? null}
              />
            </dl>

            {/* Says it plainly rather than looking like it lost a game. Signing
                in is offered on the summary screen, so the account does not
                exist while the game that led to it is being filed. */}
            <p className="mt-4 inline-flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              Only games finished while signed in appear here. Earlier games saved
              in this browser can still count toward your streak.
            </p>

            <h2 className="mt-10 text-xl font-semibold tracking-tight">Finished games</h2>

            {entries.length === 0 ? (
              <EmptyState
                className="mt-4"
                icon={CalendarDays}
                title="No games yet"
                description="Finish a game while signed in and it will appear here."
                action={
                  <PlayButton href="/game">
                    Play a game
                  </PlayButton>
                }
              />
            ) : (
              <>
                <div className="surface-card mt-4 overflow-hidden rounded-lg">
                  <table className="w-full text-sm tabular">
                    <caption className="sr-only">Finished games in Toronto time</caption>
                    <thead>
                      <tr className="border-b bg-muted/60 text-left text-xs text-muted-foreground">
                        <th scope="col" className="px-2 py-3 font-medium sm:px-5">Date</th>
                        <th scope="col" className="px-2 py-3 font-medium sm:px-5">Mode</th>
                        <th scope="col" className="px-2 py-3 font-medium sm:px-5 text-right">Rounds</th>
                        <th scope="col" className="px-2 py-3 font-medium sm:px-5 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((entry) => (
                        <tr
                          key={entry.sessionId}
                          className="border-b last:border-0"
                        >
                          <td className="px-2 py-3 sm:px-5 font-medium">
                            {completedLabel(entry.completedAt)}
                          </td>
                          <td className="px-2 py-3 sm:px-5 text-muted-foreground">
                            {modeLabel(entry.mode)}
                          </td>
                          <td className="px-2 py-3 sm:px-5 text-right text-muted-foreground">
                            {entry.roundsPlayed}
                          </td>
                          <td
                            className={cn(
                              "px-2 py-3 sm:px-5 text-right font-semibold tabular-nums",
                              entry.sessionId === bestGame?.sessionId &&
                                "text-success"
                            )}
                          >
                            {entry.totalScore.toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(page > 1 || hasNextPage) && (
                  <div className="mt-4 flex items-center justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={page === 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Newer
                    </Button>
                    <span className="text-xs text-muted-foreground">Page {page}</span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!hasNextPage}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Older
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* Outside the block above, so an account whose history will not load
            can still be deleted. */}
        {!isLoading && signedIn && (
          <DeleteAccount onDeleted={() => setDeleted(true)} />
        )}
      </div>
    </section>
  );
}

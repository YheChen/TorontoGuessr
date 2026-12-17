"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Medal, Trophy, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayButton } from "@/components/site/play-button";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/components/ui/pagination";
import { EmptyState, ErrorCard, LoadingScreen } from "@/components/site/states";
import { ScoreRange } from "@/components/score-range";
import { cn } from "@/lib/utils";
import { fetchLeaderboard } from "@/lib/api";
import type { LeaderboardPeriod, LeaderboardResponse } from "@/lib/types";

const LEADERBOARD_OPTIONS: Array<{
  value: LeaderboardPeriod;
  label: string;
  description: string;
}> = [
  {
    value: "lifetime",
    label: "All time",
    description: "Each player’s best score of all time.",
  },
  {
    value: "daily",
    label: "24 hours",
    description: "Each player’s best score from the last 24 hours.",
  },
  {
    value: "weekly",
    label: "7 days",
    description: "Each player’s best score from the last 7 days.",
  },
  {
    value: "monthly",
    label: "30 days",
    description: "Each player’s best score from the last 30 days.",
  },
];

const completedAtFormatter = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});
const formatDate = (value: string) =>
  completedAtFormatter.format(new Date(value));

const PREVIEW_LIMIT = 5;
const EXPANDED_LIMIT = 25;

function getPaginationItems(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items: Array<number | "start-ellipsis" | "end-ellipsis"> = [1];
  const startPage = Math.max(2, currentPage - 1);
  const endPage = Math.min(totalPages - 1, currentPage + 1);

  if (startPage > 2) {
    items.push("start-ellipsis");
  }

  for (let pageNumber = startPage; pageNumber <= endPage; pageNumber += 1) {
    items.push(pageNumber);
  }

  if (endPage < totalPages - 1) {
    items.push("end-ellipsis");
  }

  items.push(totalPages);
  return items;
}

const MEDALS = ["text-medal-gold", "text-medal-silver", "text-medal-bronze"];

export function SelectedBoard() {
  const params = useSearchParams();
  const board = params.get("board") === "challenge" ? "challenge" : "global";
  const isChallenge = board === "challenge";
  const boardLabel = isChallenge ? "Daily challenge" : "Global";
  return (
    <>
      <div className="mt-6 flex items-center justify-between gap-2 border-b">
        <nav aria-label="Leaderboards" className="flex gap-3 min-[375px]:gap-6">
          {[
            { label: "Global", href: "/leaderboard" },
            { label: "Daily challenge", href: "/leaderboard?board=challenge" },
          ].map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              scroll={false}
              aria-current={boardLabel === label ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 py-4 text-sm font-semibold sm:text-base",
                boardLabel === label
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <PlayButton
          href={isChallenge ? "/game?mode=daily" : "/game"}
          variant="outline"
          size="sm"
          className="px-3"
        >
          <span>
            Play
            <span className="sr-only sm:not-sr-only">
              {isChallenge ? " daily challenge" : " classic"}
            </span>
          </span>
        </PlayButton>
      </div>
      <Scores key={board} board={board} />
    </>
  );
}

function Scores({ board }: { board: "challenge" | "global" }) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const isChallenge = board === "challenge";
  const [period, setPeriod] = useState<LeaderboardPeriod>("lifetime");
  const [page, setPage] = useState(1);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const currentLimit = isExpanded ? EXPANDED_LIMIT : PREVIEW_LIMIT;

  useEffect(() => {
    let isCancelled = false;

    const loadLeaderboard = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const nextLeaderboard = await fetchLeaderboard(period, {
          page,
          limit: currentLimit,
          board,
        });
        if (!isCancelled) {
          setLeaderboard(nextLeaderboard);
        }
      } catch {
        if (!isCancelled) {
          setErrorMessage(
            "Scores are unavailable right now. Please try again.",
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadLeaderboard();

    return () => {
      isCancelled = true;
    };
  }, [board, currentLimit, page, period, reloadKey]);

  const handlePeriodChange = (nextPeriod: LeaderboardPeriod) => {
    // Clicking the already-active period must be a no-op. Otherwise the clear
    // below strands the UI: no fetch dependency changes, so the effect never
    // refetches and the empty state shows over the cleared data.
    if (nextPeriod === period) return;
    setPeriod(nextPeriod);
    setPage(1);
    setIsExpanded(false);
    setLeaderboard(null);
    setIsLoading(true);
  };

  const goToPage = (nextPage: number) => {
    if (page === nextPage) return;
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: "start", behavior: "instant" });
    setPage(nextPage);
  };

  const activeOption = LEADERBOARD_OPTIONS.find(
    (option) => option.value === period,
  )!;
  const entries = leaderboard?.entries ?? [];
  const totalEntries = leaderboard?.total ?? 0;
  const totalPages = leaderboard?.totalPages ?? 1;
  const currentPage = leaderboard?.page ?? page;
  const currentPageSize = leaderboard?.limit ?? currentLimit;
  const rankOffset = (currentPage - 1) * currentPageSize;
  const showingFrom = totalEntries === 0 ? 0 : rankOffset + 1;
  const showingTo = totalEntries === 0 ? 0 : rankOffset + entries.length;
  const paginationItems = getPaginationItems(currentPage, totalPages);
  // By design, the all-time board expands to a top-25 view (no pagination),
  // while the time-bounded boards keep paging after the preview. The daily
  // challenge board is a single-day top list, so it never paginates either.
  const shouldPaginateExpanded =
    isExpanded && board === "global" && period !== "lifetime";
  const showMoreAvailable =
    !isLoading && !errorMessage && !isExpanded && totalEntries > PREVIEW_LIMIT;

  // The board lists each player once, at their best game, so the total is a
  // count of players rather than of games.
  const total = totalEntries.toLocaleString("en-CA");
  const summary = shouldPaginateExpanded
    ? `${showingFrom}–${showingTo} of ${total} players`
    : totalEntries === entries.length
      ? `${total} ${totalEntries === 1 ? "player" : "players"}`
      : `Top ${entries.length} of ${total} players`;

  return (
    <>
      <div className="my-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {isChallenge ? (
          <p className="text-sm text-muted-foreground">
            Today’s five locations reset at midnight in Toronto.
          </p>
        ) : (
          <ScoreRange
            options={LEADERBOARD_OPTIONS}
            value={period}
            onChange={handlePeriodChange}
          />
        )}
        <p
          role="status"
          className="text-sm text-muted-foreground tabular empty:hidden"
        >
          {!isLoading && !errorMessage && entries.length > 0 && summary}
        </p>
      </div>

      <div ref={results} tabIndex={-1} className="scroll-mt-24 outline-hidden">
        {isLoading && (
          <LoadingScreen
            title={
              isChallenge
                ? "Loading daily challenge scores…"
                : "Loading global scores…"
            }
          />
        )}

        {!isLoading && errorMessage && (
          <ErrorCard
            title="Couldn’t load the leaderboard"
            message={errorMessage}
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        )}

        {!isLoading && !errorMessage && entries.length === 0 && (
          <EmptyState
            icon={Trophy}
            title="No scores yet"
            description={
              isChallenge
                ? "No one has finished today’s challenge yet."
                : "Finish a game to put a score on the board for this period."
            }
          />
        )}

        {!isLoading && !errorMessage && entries.length > 0 && (
          <div className="space-y-6">
            <div className="overflow-hidden rounded-lg border bg-card">
              <table className="w-full table-fixed text-left text-sm">
                <caption className="sr-only">
                  {isChallenge
                    ? "Today’s daily challenge scores."
                    : activeOption.description}
                </caption>
                <thead className="border-b bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th
                      scope="col"
                      className="w-14 py-3 pl-3 font-medium sm:w-24 sm:pl-6"
                    >
                      Rank
                    </th>
                    <th scope="col" className="py-3 pr-2 font-medium">
                      Player
                    </th>
                    <th
                      scope="col"
                      className="hidden w-52 py-3 font-medium sm:table-cell"
                    >
                      Finished
                    </th>
                    <th
                      scope="col"
                      className="w-20 py-3 pr-3 text-right font-medium sm:w-32 sm:pr-6"
                    >
                      Points
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {entries.map((entry, index) => {
                    const rank = rankOffset + index + 1;
                    return (
                      <tr
                        key={entry.id}
                        data-testid="leaderboard-row"
                        className="hover:bg-muted/40"
                      >
                        <td className="py-4 pl-3 font-semibold tabular sm:pl-6">
                          <span className="inline-flex items-center gap-1.5 sm:gap-2">
                            {rank}
                            {rank <= 3 && (
                              <Medal
                                aria-hidden="true"
                                className={cn("size-4", MEDALS[rank - 1])}
                              />
                            )}
                          </span>
                        </td>
                        <th
                          scope="row"
                          className="py-4 pr-2 font-semibold sm:text-base"
                        >
                          <span className="block wrap-anywhere">
                            {entry.username}
                          </span>
                          <time
                            dateTime={entry.completedAt}
                            className="mt-0.5 block text-xs font-normal text-muted-foreground sm:hidden"
                          >
                            {formatDate(entry.completedAt)}
                          </time>
                        </th>
                        <td className="hidden py-4 text-muted-foreground sm:table-cell">
                          <time dateTime={entry.completedAt}>
                            {formatDate(entry.completedAt)}
                          </time>
                        </td>
                        <td className="py-4 pr-3 text-right text-base font-bold tabular sm:pr-6">
                          {entry.totalScore.toLocaleString("en-CA")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {showMoreAvailable && (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    results.current?.focus({ preventScroll: true });
                    setIsExpanded(true);
                    setPage(1);
                  }}
                >
                  {isChallenge || period === "lifetime"
                    ? `Show top ${Math.min(totalEntries, EXPANDED_LIMIT)}`
                    : "Show all scores"}
                </Button>
              </div>
            )}

            {shouldPaginateExpanded && totalPages > 1 && (
              <Pagination className="pt-2">
                <PaginationContent className="flex-wrap justify-center gap-2">
                  <PaginationItem>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Previous page"
                      disabled={!leaderboard?.hasPreviousPage}
                      onClick={() => goToPage(page - 1)}
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                  </PaginationItem>

                  <PaginationItem className="mx-2 text-sm tabular sm:hidden">
                    Page {currentPage} of {totalPages}
                  </PaginationItem>
                  {paginationItems.map((item) => (
                    <PaginationItem key={item} className="hidden sm:block">
                      {typeof item === "number" ? (
                        <Button
                          type="button"
                          size="icon"
                          variant={item === currentPage ? "default" : "outline"}
                          onClick={() => goToPage(item)}
                          aria-current={
                            item === currentPage ? "page" : undefined
                          }
                          aria-label={`Page ${item}`}
                          className="tabular"
                        >
                          {item}
                        </Button>
                      ) : (
                        <PaginationEllipsis />
                      )}
                    </PaginationItem>
                  ))}

                  <PaginationItem>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Next page"
                      disabled={!leaderboard?.hasNextPage}
                      onClick={() => goToPage(page + 1)}
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            )}
          </div>
        )}
      </div>
    </>
  );
}

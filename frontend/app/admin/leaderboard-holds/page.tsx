"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { fetchLeaderboardHolds, updateLeaderboardHold } from "@/lib/api";
import type {
  BoardStatus,
  HoldAction,
  HoldEntry,
  HoldListResponse,
  HoldListView,
} from "@/lib/types";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/site/spinner";
import { cn } from "@/lib/utils";

/** Shared with the location review page, so one token opens both. */
const TOKEN_STORAGE_KEY = "adminReviewToken";

/*
 * The admin token as an external store, read with useSyncExternalStore: the
 * server renders without it and the browser picks it up from storage, with no
 * effect copying it into state. The in-memory copy keeps the page usable when
 * storage is blocked.
 */
const tokenListeners = new Set<() => void>();
let memoryToken: string | null = null;

function subscribeToToken(listener: () => void) {
  tokenListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    tokenListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? memoryToken;
  } catch {
    return memoryToken;
  }
}

function storeToken(token: string | null) {
  memoryToken = token;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Blocked storage: the in-memory copy lasts as long as the page.
  }
  for (const listener of tokenListeners) {
    listener();
  }
}

interface LoadResult {
  /** Which request this answers, so a stale answer is never shown as current. */
  key: string;
  list: HoldListResponse | null;
  error: string | null;
}

const VIEWS: Array<{ value: HoldListView; label: string; description: string }> = [
  {
    value: "held",
    label: "Held",
    description: "Every game kept off the public boards, newest first.",
  },
  {
    value: "top",
    label: "Top scores",
    description: "Every recent top score, shown or held, newest first.",
  },
];

const timestampFormatter = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatWhen(value: string | null) {
  return value ? timestampFormatter.format(new Date(value)) : "-";
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "-";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

const STATUS_LABELS: Record<BoardStatus, string> = {
  eligible: "Shown",
  held: "Held",
  released: "Released",
};

const STATUS_VARIANTS: Record<BoardStatus, BadgeProps["variant"]> = {
  eligible: "success",
  held: "destructive",
  released: "info",
};

function describeHoldReason(reason: string | null): string {
  if (!reason) return "-";
  if (reason === "repeat-top-score") return "Repeat top score";
  if (reason === "admin") return "Held by hand";
  if (reason.startsWith("backfill-")) return `Backfill ${reason.slice("backfill-".length)}`;
  return reason;
}

function describeRule(list: HoldListResponse | null) {
  if (!list) return null;
  if (!list.rule) {
    return `Automatic holds are off. Top scores start at ${list.minScore.toLocaleString("en-CA")}.`;
  }
  const { allowed, minScore, windowHours } = list.rule;
  const line = minScore.toLocaleString("en-CA");
  if (allowed === 0) {
    return `Every top score (${line} or more) is held until released.`;
  }
  return `A top score (${line} or more) is held when the same account, IP or browser already has ${allowed} in the last ${windowHours} hours.`;
}

export default function LeaderboardHoldsPage() {
  const adminToken = useSyncExternalStore(
    subscribeToToken,
    readStoredToken,
    () => null
  );
  // What is typed, once something is; until then the input shows the stored token.
  const [tokenDraft, setTokenDraft] = useState<string | null>(null);
  const tokenInput = tokenDraft ?? adminToken ?? "";
  const [view, setView] = useState<HoldListView>("held");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<LoadResult | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const requestKey = adminToken
    ? [adminToken, view, page, reloadKey].join("\n")
    : null;

  useEffect(() => {
    if (!adminToken || !requestKey) {
      return;
    }
    let cancelled = false;
    fetchLeaderboardHolds(view, page, adminToken).then(
      (list) => {
        if (!cancelled) setResult({ key: requestKey, list, error: null });
      },
      (error: unknown) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            list: null,
            error:
              error instanceof Error ? error.message : "Could not load held games.",
          });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [adminToken, view, page, requestKey]);

  const isLoading = requestKey !== null && result?.key !== requestKey;
  // The previous page stays up, dimmed, while the next one loads.
  const list = adminToken ? (result?.list ?? null) : null;
  const loadError = result && result.key === requestKey ? result.error : null;
  const errorMessage = actionError ?? loadError;

  const handleConnect = () => {
    const nextToken = tokenInput.trim();
    setStatusMessage(null);
    setTokenDraft(null);
    if (!nextToken) {
      storeToken(null);
      setResult(null);
      setActionError("Enter an admin token to see held games.");
      return;
    }
    setActionError(null);
    setPage(1);
    setReloadKey((key) => key + 1);
    storeToken(nextToken);
  };

  const changeView = (nextView: HoldListView) => {
    setView(nextView);
    setPage(1);
    setStatusMessage(null);
    setActionError(null);
  };

  const changePage = (nextPage: number) => {
    setPage(Math.max(1, nextPage));
    setStatusMessage(null);
    setActionError(null);
  };

  const handleAction = async (entry: HoldEntry, action: HoldAction) => {
    if (!adminToken) return;
    setPendingId(entry.id);
    setActionError(null);
    setStatusMessage(null);
    try {
      const { game } = await updateLeaderboardHold(entry.id, action, adminToken);
      setResult((current) =>
        current?.list
          ? {
              ...current,
              list: {
                ...current.list,
                entries: current.list.entries.map((item) =>
                  item.id === game.id ? game : item
                ),
              },
            }
          : current
      );
      const what = `${game.accountName ?? game.username}'s ${game.totalScore.toLocaleString("en-CA")}`;
      setStatusMessage(
        action === "hold"
          ? `Held ${what}. The boards drop it within a couple of minutes.`
          : `Released ${what}. The boards show it within a couple of minutes.`
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not update that game."
      );
    } finally {
      setPendingId(null);
    }
  };

  const activeView = VIEWS.find((item) => item.value === view) ?? VIEWS[0]!;
  const rule = describeRule(list);

  return (
    <section className="container py-10 sm:py-12">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Leaderboard holds
          </h1>
          <p className="mt-3 max-w-2xl text-pretty text-muted-foreground">
            Games kept off the public leaderboards. A held game still finishes
            normally and still shows to the player who played it; only the
            public boards leave it out.
          </p>
          {rule && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{rule}</p>}
        </div>

        <div className="surface-card w-full max-w-md rounded-lg p-5 lg:shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Admin access</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            The same token as location review.
          </p>
          <Input
            type="password"
            value={tokenInput}
            onChange={(event) => setTokenDraft(event.target.value)}
            placeholder="Admin review token"
            aria-label="Admin review token"
            className="mt-3"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={handleConnect}>
              Connect
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTokenDraft(null);
                setResult(null);
                setStatusMessage(null);
                setActionError(null);
                storeToken(null);
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-3 border-b">
        <nav aria-label="Lists" className="flex gap-6">
          {VIEWS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-current={view === item.value ? "page" : undefined}
              onClick={() => changeView(item.value)}
              className={cn(
                "-mb-px border-b-2 py-3 text-sm font-semibold",
                view === item.value
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <p className="pb-3 text-sm text-muted-foreground">{activeView.description}</p>
      </div>

      {(errorMessage || statusMessage) && (
        <div className="mt-6 space-y-2">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
            >
              {errorMessage}
            </div>
          )}
          {statusMessage && (
            <div
              role="status"
              className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm font-medium text-success"
            >
              {statusMessage}
            </div>
          )}
        </div>
      )}

      <div className="mt-6">
        {adminToken && isLoading && !list && (
          <div className="surface-card flex items-center justify-center gap-3 rounded-lg py-16 text-sm text-muted-foreground">
            <Spinner size={26} />
            Loading games…
          </div>
        )}

        {adminToken && list && list.entries.length === 0 && (
          <div className="surface-card rounded-lg px-8 py-14 text-center text-sm text-muted-foreground">
            {view === "held" ? "No game is held." : "No top scores yet."}
          </div>
        )}

        {adminToken && list && list.entries.length > 0 && (
          <>
            <div className="surface-card overflow-x-auto rounded-lg">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Finished</th>
                    <th className="px-4 py-3 font-semibold">Player</th>
                    <th className="px-4 py-3 text-right font-semibold">Score</th>
                    <th className="px-4 py-3 text-right font-semibold">Took</th>
                    <th className="px-4 py-3 font-semibold">Board</th>
                    <th className="px-4 py-3 font-semibold">Why</th>
                    <th className="whitespace-nowrap px-4 py-3 font-semibold" title="The first characters of the day's IP and browser keys. Equal values on the same day are the same IP or browser.">
                      IP · browser
                    </th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y", isLoading && "opacity-60")}>
                  {list.entries.map((entry) => {
                    const isHeld = entry.boardStatus === "held";
                    return (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap px-4 py-3 tabular">
                          {formatWhen(entry.completedAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">
                            {entry.accountName ?? entry.username}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {entry.accountName
                              ? `Account · saved as ${entry.username}`
                              : "Guest"}
                            {entry.mode !== "classic" && ` · ${entry.mode}`}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular">
                          {entry.totalScore.toLocaleString("en-CA")}
                        </td>
                        <td className="px-4 py-3 text-right tabular">
                          {formatDuration(entry.durationSeconds)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={STATUS_VARIANTS[entry.boardStatus]}>
                            {STATUS_LABELS[entry.boardStatus]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {describeHoldReason(entry.heldReason)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                          {entry.ipGroup ?? "-"} · {entry.browserGroup ?? "-"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={isHeld ? "outline" : "destructive"}
                            disabled={pendingId !== null}
                            aria-label={`${isHeld ? "Release" : "Hold"} ${entry.accountName ?? entry.username}'s ${entry.totalScore}`}
                            onClick={() => void handleAction(entry, isHeld ? "release" : "hold")}
                          >
                            {pendingId === entry.id ? (
                              <Spinner size={14} />
                            ) : isHeld ? (
                              "Release"
                            ) : (
                              "Hold"
                            )}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>
                Page {list.page} of {list.totalPages} ·{" "}
                {list.total.toLocaleString("en-CA")} {list.total === 1 ? "game" : "games"}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!list.hasPreviousPage || isLoading}
                  onClick={() => changePage(page - 1)}
                >
                  <ChevronLeft className="size-4" />
                  Newer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!list.hasNextPage || isLoading}
                  onClick={() => changePage(page + 1)}
                >
                  Older
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

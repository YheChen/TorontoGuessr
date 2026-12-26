"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Crosshair,
  Play,
  RotateCcw,
  Trophy,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GameMap, type GuessPin } from "@/components/game-map";
import GamePanorama from "@/components/gamepanorama";
import { LobbyScoreboard } from "@/components/lobby-scoreboard";
import { LoadingScreen, ErrorCard } from "@/components/site/states";
import { cn } from "@/lib/utils";
import {
  advanceLobby,
  fetchLobbyState,
  joinLobby,
  rematchLobby,
  startLobby,
  submitLobbyGuess,
} from "@/lib/api";
import {
  guessProgress,
  playerColor,
  readLobbyToken,
  secondsUntil,
  writeLobbyToken,
} from "@/lib/lobby-client";
import { subscribeToLobby } from "@/lib/lobby-realtime";
import type { GuessLocation, LobbyState } from "@/lib/types";

/** Polling cadence when the push socket is not carrying changes. */
const POLL_INTERVAL_MS = 2000;
/** Slower safety net once push is live: it only has to catch missed messages. */
const POLL_INTERVAL_PUSHED_MS = 10000;
/** A change can arrive as a burst (a guess that also reveals); coalesce them. */
const REFETCH_DEBOUNCE_MS = 120;
/**
 * How often a finished lobby checks whether the host started another game.
 *
 * Far slower than gameplay polling because the only thing being waited for is one
 * button press, and a few seconds late costs nothing.
 */
const REMATCH_POLL_MS = 3000;
/**
 * How long to keep watching. A tab left open on a final scoreboard should not
 * poll for the rest of the day, so the watch gives up and says so rather than
 * running until the lobby expires and starts answering 404.
 */
const REMATCH_WATCH_MS = 10 * 60 * 1000;
const MAX_ROUND_SCORE = 5000;

function sanitizeName(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, "").slice(0, 10);
}

export function LobbyRoom({ joinCode }: { joinCode: string }) {
  const [playerToken, setPlayerToken] = useState<string | null>(null);
  // Guards the first fetch: reading the saved token is a client-only effect, so
  // polling before it lands would flash the join screen at a seated player.
  const [tokenChecked, setTokenChecked] = useState(false);
  const [state, setState] = useState<LobbyState | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [guessLocation, setGuessLocation] = useState<GuessLocation | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [now, setNow] = useState(0);
  // True while the push socket is live; polling backs off to a safety net.
  const [pushConnected, setPushConnected] = useState(false);
  // Tracks which round the local pin belongs to, so it clears on a new round.
  const pinRoundRef = useRef<number | null>(null);
  // True once this player has been handed the host role mid-lobby. The controls
  // appearing is the real signal, but a Start button materialising with no
  // explanation reads as a glitch, so it gets a sentence.
  const [becameHost, setBecameHost] = useState(false);
  const wasHostRef = useRef<boolean | null>(null);
  // True once the finished lobby has stopped watching for a rematch.
  const [rematchWatchEnded, setRematchWatchEnded] = useState(false);

  useEffect(() => {
    setPlayerToken(readLobbyToken(joinCode));
    setTokenChecked(true);
  }, [joinCode]);

  const load = useCallback(
    async (token: string | null) => {
      try {
        const next = await fetchLobbyState(joinCode, token);
        setState(next);
        setFetchedAt(Date.now());
        setErrorMessage(null);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "Could not load the lobby.",
        );
      }
    },
    [joinCode],
  );

  // Poll for shared state. The backend settles the lobby on every read, so
  // polling is also what drives round progression forward. A finished lobby is
  // terminal: stop polling so viewers do not hammer the API forever.
  // While push is connected this drops to a slow safety net.
  const lobbyFinished = state?.status === "finished";
  useEffect(() => {
    if (!tokenChecked || lobbyFinished) return;
    let cancelled = false;
    void load(playerToken);
    const timer = window.setInterval(
      () => {
        if (!cancelled) void load(playerToken);
      },
      pushConnected ? POLL_INTERVAL_PUSHED_MS : POLL_INTERVAL_MS,
    );
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [load, playerToken, tokenChecked, lobbyFinished, pushConnected]);

  // Push: refetch as soon as the backend says something moved, instead of
  // waiting out the poll. Debounced because one action can emit a burst.
  useEffect(() => {
    if (!tokenChecked || lobbyFinished) return;

    let debounce: number | undefined;
    const subscription = subscribeToLobby(
      joinCode,
      () => {
        window.clearTimeout(debounce);
        debounce = window.setTimeout(
          () => void load(playerToken),
          REFETCH_DEBOUNCE_MS,
        );
      },
      setPushConnected,
    );

    return () => {
      window.clearTimeout(debounce);
      subscription?.unsubscribe();
      setPushConnected(false);
    };
  }, [joinCode, load, playerToken, tokenChecked, lobbyFinished]);

  /**
   * While the lobby is finished, watch for the host starting another game.
   *
   * Only commit a new snapshot once the game is running again.
   */
  useEffect(() => {
    if (!tokenChecked || !lobbyFinished) return;

    let cancelled = false;
    let waited = 0;

    const timer = window.setInterval(() => {
      waited += REMATCH_POLL_MS;
      if (waited >= REMATCH_WATCH_MS) {
        window.clearInterval(timer);
        if (!cancelled) setRematchWatchEnded(true);
        return;
      }

      void (async () => {
        try {
          const next = await fetchLobbyState(joinCode, playerToken);
          // Still finished means the host has not pressed anything yet. Dropping
          // it keeps the final scoreboard perfectly still.
          if (!cancelled && next.status !== "finished") {
            setState(next);
            setFetchedAt(Date.now());
          }
        } catch {
          // Transient; the next tick tries again. A failure here must not replace
          // the final scoreboard with an error.
        }
      })();
    }, REMATCH_POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [tokenChecked, lobbyFinished, joinCode, playerToken]);

  // Notice the moment the host role arrives. Keyed off the payload rather than a
  // message from the server, because the server does not need to know or care which
  // client was watching when it happened.
  useEffect(() => {
    const isHostNow = state?.you?.isHost ?? null;
    if (isHostNow === null) return;
    if (wasHostRef.current === false && isHostNow) {
      setBecameHost(true);
    }
    wasHostRef.current = isHostNow;
  }, [state?.you?.isHost]);

  // Local 1s tick so the countdown moves between polls.
  useEffect(() => {
    if (state?.status !== "in_progress") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state?.status]);

  useEffect(() => {
    if (copyStatus !== "copied") return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  // A new round clears the previous pin.
  useEffect(() => {
    if (!state) return;
    if (pinRoundRef.current !== state.currentRound) {
      pinRoundRef.current = state.currentRound;
      setGuessLocation(null);
    }
  }, [state]);

  const handleJoin = async () => {
    if (isJoining) return;
    setIsJoining(true);
    setJoinError(null);
    try {
      const joined = await joinLobby(joinCode, displayName);
      writeLobbyToken(joinCode, joined.playerToken);
      setPlayerToken(joined.playerToken);
    } catch (error) {
      setJoinError(
        error instanceof Error ? error.message : "Could not join that lobby.",
      );
    } finally {
      setIsJoining(false);
    }
  };

  const runAction = async (
    action: () => Promise<LobbyState>,
    failureMessage: string,
  ) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setActionMessage(null);
    try {
      const next = await action();
      setState(next);
      setFetchedAt(Date.now());
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : failureMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStart = () =>
    playerToken &&
    runAction(
      () => startLobby(joinCode, playerToken),
      "Could not start the game.",
    );

  const handleRematch = async () => {
    if (!playerToken) return;
    // Cleared so a stale "watch ended" note cannot sit under a game that is now
    // running, in case the host presses this after the watch window lapsed.
    setRematchWatchEnded(false);
    await runAction(
      () => rematchLobby(joinCode, playerToken),
      "Could not start another game.",
    );
  };

  const handleAdvance = () =>
    playerToken &&
    runAction(
      () => advanceLobby(joinCode, playerToken),
      "Could not advance the round.",
    );

  const handleSubmit = async () => {
    if (!playerToken) return;
    await runAction(
      () => submitLobbyGuess(joinCode, playerToken, guessLocation),
      "Could not submit your guess.",
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/lobby/${joinCode}`,
      );
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  // Stable colour per player, assigned by join order (the backend's ordering).
  const colorIndex = useMemo(() => {
    const map = new Map<string, number>();
    (state?.players ?? []).forEach((player, index) =>
      map.set(player.playerId, index),
    );
    return map;
  }, [state?.players]);

  const revealPins = useMemo<GuessPin[]>(() => {
    if (!state?.roundRevealed) return [];
    return state.players
      .filter((player) => player.guessLocation)
      .map((player) => ({
        id: player.playerId,
        label: player.displayName,
        location: player.guessLocation as GuessLocation,
        color: playerColor(colorIndex.get(player.playerId) ?? 0),
        distanceKm: player.roundDistance ?? null,
      }));
  }, [state, colorIndex]);

  if (!state && !errorMessage) {
    return (
      <section className="container py-10">
        <div className="mx-auto max-w-xl">
          <LoadingScreen
            title="Loading lobby…"
            description={`Looking up lobby ${joinCode}.`}
          />
        </div>
      </section>
    );
  }

  if (!state) {
    return (
      <section className="container py-10">
        <div className="mx-auto max-w-xl">
          <ErrorCard
            title="Lobby unavailable"
            message={errorMessage ?? "That lobby could not be loaded."}
            onRetry={() => void load(playerToken)}
          />
          <div className="mt-4 flex justify-center">
            <Button asChild variant="outline">
              <Link href="/lobby">Back to multiplayer</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // Not in this lobby yet: offer to take a seat.
  if (!state.you) {
    const full = state.players.length >= 8;
    const started = state.status !== "waiting";
    return (
      <section className="container max-w-lg py-10 sm:py-14">
        <p className="mb-3 text-sm text-muted-foreground">
          Lobby{" "}
          <span className="font-mono font-semibold text-foreground">
            {joinCode}
          </span>
        </p>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {started
            ? "This game has already started"
            : full
              ? "This lobby is full"
              : "Join this lobby"}
        </h1>
        <p className="mt-3 text-muted-foreground">
          {started || full
            ? "Ask for a new lobby code, or start your own game."
            : `${state.players.length} player${state.players.length === 1 ? "" : "s"} waiting.`}
        </p>

        {!started && !full && (
          <form
            className="mt-7 border-y py-6"
            onSubmit={(event) => {
              event.preventDefault();
              void handleJoin();
            }}
          >
            <label htmlFor="join-name" className="text-sm font-semibold">
              Your name{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <div className="mt-2 flex gap-2">
              <Input
                id="join-name"
                autoComplete="nickname"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(sanitizeName(event.target.value));
                  setJoinError(null);
                }}
                placeholder="Guest"
                maxLength={10}
                disabled={isJoining}
                aria-describedby="join-hint"
                className="h-11 min-w-0 flex-1"
              />
              <Button type="submit" size="lg" disabled={isJoining}>
                {isJoining ? "Joining…" : "Join"}
              </Button>
            </div>
            <p id="join-hint" className="mt-2 text-sm text-muted-foreground">
              Up to 10 letters or numbers.
            </p>
            {joinError && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {joinError}
              </p>
            )}
          </form>
        )}

        {errorMessage && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <Link
          href="/lobby"
          className="mt-6 inline-block text-sm font-medium underline underline-offset-4"
        >
          Back to multiplayer
        </Link>
      </section>
    );
  }

  const elapsed = Math.max(0, now - fetchedAt);
  const secondsLeft = state.roundRevealed
    ? secondsUntil(state.revealDeadlineAt, state.serverTime, elapsed)
    : secondsUntil(state.roundDeadlineAt, state.serverTime, elapsed);
  const progress = guessProgress(state.players);
  const isHost = state.you.isHost;
  // One source of truth for "there is nothing after this round", used by both the
  // host's button and the countdown everyone else sees. They disagreed before:
  // the button said "See final scores" while the countdown promised a next round.
  const isLastRound = state.currentRound >= state.totalRounds;
  const maxTotal = state.totalRounds * MAX_ROUND_SCORE;
  const hostNotice = becameHost && isHost && (
    <p role="status" className="mt-3 text-sm text-muted-foreground">
      The previous host left. You’re now the host.
    </p>
  );
  const feedback = (actionMessage || errorMessage) && (
    <p role="alert" className="mt-3 text-sm text-destructive">
      {actionMessage || errorMessage}
    </p>
  );

  if (state.status === "waiting") {
    return (
      <section className="container max-w-2xl py-10 sm:py-14">
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Waiting room
        </h1>
        <p className="mt-3 text-muted-foreground">
          Share the link or lobby code with friends before the game starts.
        </p>
        <div className="mt-7 rounded-lg border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-medium text-muted-foreground">
                Lobby code
              </h2>
              <p className="mt-1 select-all font-mono text-3xl font-bold tracking-[0.12em] sm:text-4xl">
                {joinCode}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full px-5 sm:w-auto"
              onClick={() => void handleCopy()}
            >
              {copyStatus === "copied" ? (
                <Check className="text-success" />
              ) : (
                <Copy />
              )}
              <span aria-live="polite">
                {copyStatus === "copied" ? "Link copied" : "Copy invite link"}
              </span>
            </Button>
          </div>
          {copyStatus === "failed" && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              Couldn’t copy the link. Select and share the code above instead.
            </p>
          )}
        </div>
        <h2 className="mt-8 mb-3 flex items-baseline justify-between text-lg font-semibold">
          Players
          <span
            className="text-sm font-normal text-muted-foreground tabular"
            aria-live="polite"
          >
            {state.players.length} of 8
          </span>
        </h2>
        <LobbyScoreboard
          players={state.players}
          hostPlayerId={state.hostPlayerId}
          youPlayerId={state.you.playerId}
          colorIndex={colorIndex}
          showRoundDetail={false}
          showGuessStatus={false}
          waiting
        />
        {hostNotice}
        {isHost ? (
          <Button
            type="button"
            onClick={() => void handleStart()}
            disabled={isSubmitting}
            size="lg"
            className="mt-6 w-full sm:w-auto"
          >
            <Play />
            {isSubmitting ? "Starting…" : "Start game"}
          </Button>
        ) : (
          <p role="status" className="mt-6 text-sm text-muted-foreground">
            Waiting for the host to start…
          </p>
        )}
        {feedback}
      </section>
    );
  }

  if (state.status === "finished") {
    const highScore = Math.max(
      ...state.players.map((player) => player.totalScore),
    );
    const winners = state.players.filter(
      (player) => player.totalScore === highScore,
    );

    return (
      <section className="container max-w-2xl py-10 sm:py-14">
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Final scores
        </h1>
        {winners.length > 0 && (
          <p className="mt-4 mb-7 text-lg text-muted-foreground">
            <strong className="font-semibold text-foreground">
              {winners.length === 1
                ? winners[0].displayName + " wins"
                : "Tie for first"}
            </strong>{" "}
            with {highScore.toLocaleString("en-US")} out of{" "}
            {maxTotal.toLocaleString("en-US")} points.
          </p>
        )}
        <LobbyScoreboard
          players={state.players}
          hostPlayerId={state.hostPlayerId}
          youPlayerId={state.you.playerId}
          colorIndex={colorIndex}
          showRoundDetail={false}
          showGuessStatus={false}
        />
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {isHost ? (
            <Button
              type="button"
              size="lg"
              onClick={() => void handleRematch()}
              disabled={isSubmitting}
            >
              <RotateCcw />
              {isSubmitting ? "Starting…" : "Play again"}
            </Button>
          ) : (
            <Button asChild size="lg">
              <Link href="/lobby">
                <Users />
                New lobby
              </Link>
            </Button>
          )}
          <Button asChild size="lg" variant="outline">
            <Link href="/leaderboard">
              <Trophy />
              View leaderboard
            </Link>
          </Button>
        </div>

        {hostNotice}
        <p className="mt-4 text-sm text-muted-foreground">
          {isHost
            ? `Play again to reset scores and start five new rounds with everyone in lobby ${state.joinCode}.`
            : rematchWatchEnded
              ? "Reload this page if the host starts another game."
              : "Stay here to join automatically if the host starts another game."}
        </p>
        {feedback}
      </section>
    );
  }

  // ---- in progress: guessing or reveal ----
  const revealed = state.roundRevealed;

  return (
    <section className="mx-auto grid w-full max-w-[1500px] gap-3 px-3 py-3 sm:px-4 lg:h-[max(32rem,calc(100dvh-4rem))] lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:grid-rows-[auto_auto_minmax(0,1fr)] lg:gap-5 lg:px-6 lg:py-5">
      <header className="flex items-center justify-between gap-2 lg:col-start-1 lg:row-start-1 lg:border-b lg:pb-4">
        <div>
          <h1 className="text-base font-semibold tracking-tight sm:text-xl">
            Round {state.currentRound} of {state.totalRounds}
          </h1>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {revealed
              ? "Round results"
              : `${progress.guessed} of ${progress.total} locked in`}
          </p>
        </div>
        <span
          role="timer"
          className={cn(
            "text-3xl font-bold tracking-tight tabular",
            secondsLeft <= 10 && "text-toronto-red",
          )}
        >
          {secondsLeft}s
        </span>
      </header>

      {/* Keep a single billed panorama and map mounted across round transitions.
          While the results are visible, the inert panorama stays sized but out
          of the flow. On phones both viewers precede the actions and scores. */}
      <div className="relative min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:h-full">
        <div
          inert={revealed}
          className={cn(
            "h-[max(13rem,calc(58dvh-7.5rem))] w-full overflow-hidden rounded-t-lg lg:h-full [&>div]:min-h-0 [&>div]:rounded-t-lg",
            revealed
              ? "pointer-events-none invisible absolute inset-x-0 top-0"
              : "relative",
          )}
        >
          {state.round && (
            <GamePanorama
              panoId={state.round.panoId}
              heading={state.round.heading}
              pitch={state.round.pitch}
              zoom={state.round.zoom}
            />
          )}
        </div>
        <div
          className={cn(
            "overflow-hidden rounded-t-lg [&>div]:min-h-0 [&>div]:rounded-t-lg",
            revealed
              ? "h-[max(15rem,44dvh)] w-full lg:h-full"
              : // bottom-8 keeps the map clear of Google's copyright and links along
                // the bottom of Street View.
                "mt-2 h-[max(13rem,calc(42dvh-6rem))] lg:absolute lg:right-4 lg:bottom-8 lg:z-20 lg:mt-0 lg:h-[min(32dvh,280px)] lg:min-h-[220px] lg:w-[340px] lg:border-4 lg:border-card lg:shadow-lg xl:w-[380px]",
          )}
        >
          <GameMap
            onMapClick={(lat, lng) => {
              if (!revealed && !state.you?.hasGuessed) {
                setGuessLocation({ lat, lng });
              }
            }}
            guessLocation={revealed ? null : guessLocation}
            actualLocation={revealed ? state.actualLocation : null}
            isGuessing={!revealed}
            guessPins={revealed ? revealPins : undefined}
            viewResetKey={state.currentRound}
          />
        </div>
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        {revealed ? (
          isHost ? (
            <Button
              type="button"
              onClick={() => void handleAdvance()}
              disabled={isSubmitting}
              size="lg"
              className="w-full"
            >
              {isSubmitting
                ? "Continuing…"
                : isLastRound
                  ? "See final scores"
                  : "Next round"}
            </Button>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              {isLastRound ? "Final scores in" : "Next round in"} {secondsLeft}s
            </p>
          )
        ) : (
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!guessLocation || isSubmitting || state.you.hasGuessed}
            size="lg"
            className="w-full"
          >
            {state.you.hasGuessed ? <Check /> : <Crosshair />}
            {state.you.hasGuessed
              ? "Guess locked in"
              : isSubmitting
                ? "Submitting…"
                : guessLocation
                  ? "Submit guess"
                  : "Place a pin to guess"}
          </Button>
        )}
        {hostNotice}
        {feedback}
      </div>

      <div className="min-w-0 pt-3 lg:col-start-1 lg:row-start-3 lg:overflow-y-auto lg:pt-0">
        <h2 className="mb-3 font-semibold">Scores</h2>
        <LobbyScoreboard
          players={state.players}
          hostPlayerId={state.hostPlayerId}
          youPlayerId={state.you.playerId}
          colorIndex={colorIndex}
          showRoundDetail={revealed}
          showGuessStatus={!revealed}
        />
      </div>
    </section>
  );
}

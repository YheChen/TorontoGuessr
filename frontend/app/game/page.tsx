"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Trophy,
  RotateCcw,
  Save,
  CalendarCheck,
  Check,
  Flag,
  MapPin,
  Crosshair,
  Play,
  Swords,
} from "lucide-react";
import { GameHUD } from "@/components/game-hud";
import { GameMap } from "@/components/game-map";
import GamePanorama from "@/components/gamepanorama";
import { RoundCountdown } from "@/components/round-countdown";
import { RoundResultCard } from "@/components/round-result-card";
import {
  EmptyState,
  ErrorCard,
  LoadingScreen,
} from "@/components/site/states";
import { CountUp } from "@/components/site/count-up";
import { PlayLimitScreen } from "@/components/site/play-limit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  fetchNextRound,
  saveScoreUsername,
  startGame as startGameRequest,
  submitGuess as submitGuessRequest,
} from "@/lib/api";
import { isPlayLimitError } from "@/lib/play-limit";
import { getSession } from "@/lib/auth-client";
import {
  hasPlayedDailyToday,
  markDailyPlayed,
} from "@/lib/daily-attempt";
import { parseGameParams } from "@/lib/game-params";
import { formatDistance } from "@/lib/format-distance";
import {
  readRememberedName,
  rememberName,
  toLeaderboardName,
} from "@/lib/leaderboard-name";
import { recordPlayedToday, type StreakState } from "@/lib/streak";
import { ShareResults } from "@/components/share-results";
import { ChallengeFriend } from "@/components/challenge-friend";
import { StreakBadge } from "@/components/streak-badge";
import { SaveProgress } from "@/components/save-progress";
import type {
  GameMode,
  GuessLocation,
  GuessResponse,
  NextRoundResponse,
  RoundSummary,
  StartGameResponse,
  SummaryResponse,
} from "@/lib/types";

type GameState =
  | "loading"
  | "guessing"
  | "submitting"
  | "results"
  // Fetching the next round because the guess response did not carry it. The
  // results stay on screen meanwhile, so the map and panorama stay mounted
  // instead of being rebuilt (and billed again) for the next round.
  | "advancing"
  | "summary"
  | "error"
  // Its own state rather than an error: nothing went wrong, the player has
  // already had their one attempt at today's challenge.
  | "daily-used"
  // Also not an error: today's games are used up (see backend play-limit.ts).
  | "play-limit";

const MAX_ROUND_SCORE = 5000;

function tierBarColor(score: number): string {
  if (score >= 4000) return "bg-success";
  if (score >= 2000) return "bg-primary";
  if (score > 0) return "bg-toronto-gold";
  return "bg-muted-foreground/40";
}

export default function Game() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  // Proof that this game is ours, issued once by /games/start and required by
  // every route that touches the game. Kept in state next to the session id and
  // always set in the same update, so a render can never pair one game's id with
  // another game's token.
  const [playToken, setPlayToken] = useState<string | null>(null);
  const [currentRound, setCurrentRound] = useState(1);
  const [totalRounds, setTotalRounds] = useState(5);
  const [currentRoundData, setCurrentRoundData] = useState<
    StartGameResponse["round"] | null
  >(null);
  const [guessLocation, setGuessLocation] = useState<GuessLocation | null>(
    null,
  );
  const [gameState, setGameState] = useState<GameState>("loading");
  // RoundSummary, not GuessResponse: the summary route no longer returns answer
  // coordinates, and nothing here needs them. A full GuessResponse still assigns
  // cleanly into this array when a guess is appended.
  const [scores, setScores] = useState<RoundSummary[]>([]);
  const [currentResult, setCurrentResult] = useState<GuessResponse | null>(
    null,
  );
  const [timeLimit, setTimeLimit] = useState(60);
  const [mode, setMode] = useState<GameMode>("classic");
  const [challengeDate, setChallengeDate] = useState<string | null>(null);
  const [challengeCode, setChallengeCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // When today's games open again, from the server's refusal.
  const [playLimitResetsAt, setPlayLimitResetsAt] = useState<string | null>(
    null,
  );
  const [usernameInput, setUsernameInput] = useState("");
  const [savedUsername, setSavedUsername] = useState("Guest 0000");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [isSavingScore, setIsSavingScore] = useState(false);
  const [streak, setStreak] = useState<StreakState | null>(null);
  // True once an account exists. A signed-in player's leaderboard name comes
  // from their account, so the guest name form is not shown to them at all.
  const [hasAccount, setHasAccount] = useState(false);
  // Which session's finish has already been counted, so a re-render of the
  // summary cannot record the same game twice.
  const countedSessionRef = useRef<string | null>(null);
  // The session-and-name pair already filed on the leaderboard, so the account
  // name effect cannot post the same thing repeatedly.
  const filedNameRef = useRef<string | null>(null);

  const totalScore = scores.reduce((sum, round) => sum + round.score, 0);

  const startGame = async () => {
    setGameState("loading");
    setErrorMessage(null);
    setUsernameInput("");
    setSavedUsername("Guest 0000");
    setSaveMessage(null);
    setSaveErrorMessage(null);
    setIsSavingScore(false);
    setPlayToken(null);
    filedNameRef.current = null;

    // The mode comes from the URL so links can target it: ?mode=daily for the
    // daily challenge, ?mode=challenge&c=CODE to replay a shared challenge.
    const { mode: requestedMode, challengeCode: requestedCode } =
      parseGameParams(
        typeof window === "undefined" ? "" : window.location.search
      );

    // Checked before the request so a returning player is told immediately instead
    // of watching a game start and then getting a 409. The server's unique index is
    // the actual guarantee; this is the courtesy.
    if (requestedMode === "daily" && hasPlayedDailyToday()) {
      setGameState("daily-used");
      return;
    }

    try {
      const game = await startGameRequest(requestedMode, requestedCode);
      if (requestedMode === "daily") {
        // Marked at start, not at finish: the answers to any round already seen
        // are out, so abandoning half way still uses the attempt up.
        markDailyPlayed();
      }
      setSessionId(game.sessionId);
      // Prefilled so a returning guest sees their own name in the field rather
      // than an empty box, even in the case where the auto-file below is skipped.
      setUsernameInput(readRememberedName() ?? "");
      setPlayToken(game.playToken ?? null);
      setSavedUsername(game.username);
      setMode(game.mode ?? requestedMode);
      setChallengeDate(game.challengeDate ?? null);
      setChallengeCode(game.challengeCode ?? requestedCode);
      setCurrentRound(game.currentRound);
      setTotalRounds(game.totalRounds);
      setCurrentRoundData(game.round);
      setGuessLocation(null);
      setScores([]);
      setCurrentResult(null);
      setTimeLimit(game.timeLimit);
      setGameState("guessing");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to start the game.";
      // The server refused because this player already has today's daily. Show the
      // same screen the local check shows, not a generic failure, and remember it
      // so the next visit does not ask again.
      if (requestedMode === "daily" && /already played/i.test(message)) {
        markDailyPlayed();
        setGameState("daily-used");
        return;
      }
      if (isPlayLimitError(error)) {
        setPlayLimitResetsAt(error.resetsAt);
        setGameState("play-limit");
        return;
      }
      setErrorMessage(message);
      setGameState("error");
    }
  };

  useEffect(() => {
    void startGame();
  }, []);

  /**
   * File a returning guest's remembered name without asking again.
   *
   * The signed-in path already does exactly this with the account name, and a
   * guest who has named a score before has told us the same thing: it just had
   * nowhere to live. Retyping it after every game is most of why 1403 of 1504
   * finished games are still called "Guest NNNN".
   *
   * Guests only. A signed-in player's name comes from their profile, and
   * syncLeaderboardName already handles that; running both would file two names
   * for one game. filedNameRef is shared with that path, so whichever fires first
   * wins and the other is a no-op.
   */
  useEffect(() => {
    if (gameState !== "summary" || !sessionId) return;
    const remembered = readRememberedName();
    if (!remembered) return;

    let cancelled = false;
    void (async () => {
      // getSession() rather than the hasAccount prop. That prop starts false and
      // only becomes true once SaveProgress has finished reading storage, so a
      // signed-in player would briefly look like a guest here and get their old
      // guest name filed before their account name arrived. Asking directly has no
      // such window.
      if (await getSession()) return;
      if (!cancelled) void syncLeaderboardName(remembered);
    })();

    return () => {
      cancelled = true;
    };
    // syncLeaderboardName is recreated every render and guards itself against
    // repeats, so it is deliberately not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, sessionId]);

  // Count the day once the game is actually finished, not when it starts, so a
  // streak reflects games played through. Keyed on the session so re-rendering
  // the summary (or replaying a challenge) cannot double count.
  useEffect(() => {
    if (gameState !== "summary" || !sessionId) return;
    if (countedSessionRef.current === sessionId) return;
    countedSessionRef.current = sessionId;
    setStreak(recordPlayedToday());
  }, [gameState, sessionId]);

  const handleMapClick = (lat: number, lng: number) => {
    if (gameState === "guessing") {
      setGuessLocation({ lat, lng });
    }
  };

  const handleUsernameChange = (value: string) => {
    setUsernameInput(value.replace(/[^A-Za-z0-9]/g, "").slice(0, 10));
    setSaveErrorMessage(null);
    setSaveMessage(null);
  };

  const handleSaveScore = async () => {
    if (!sessionId || gameState !== "summary") {
      return;
    }

    setIsSavingScore(true);
    setSaveErrorMessage(null);
    setSaveMessage(null);

    try {
      const response = await saveScoreUsername(
        sessionId,
        usernameInput,
        playToken,
      );
      setSavedUsername(response.saved.username);
      // The name the SERVER settled on, not what was typed: it owns the
      // blocked-word list and the length rule, so remembering the input could
      // prefill something it will refuse next time.
      rememberName(response.saved.username);
      setSaveMessage(`Saved as ${response.saved.username}.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not save score name.";
      setSaveErrorMessage(message);
    } finally {
      setIsSavingScore(false);
    }
  };

  /**
   * File this game under the signed-in player's account name.
   *
   * Runs without being asked, because a signed-in player is never shown the
   * guest name form: their account name is the only name they have given us, so
   * expecting a second, separate one would just lose their score.
   *
   * The two namespaces do not have the same rules, so the display name is
   * reduced to something the leaderboard can store. The server re-validates and
   * owns the blocked-word list, so its answer is what gets displayed.
   */
  const syncLeaderboardName = async (displayName: string) => {
    if (!sessionId) {
      return;
    }

    const leaderboardName = toLeaderboardName(displayName);
    if (!leaderboardName) {
      return;
    }

    const attempt = `${sessionId}:${leaderboardName}`;
    if (filedNameRef.current === attempt) {
      return;
    }
    filedNameRef.current = attempt;

    setSaveMessage(null);
    setSaveErrorMessage(null);

    try {
      const response = await saveScoreUsername(
        sessionId,
        leaderboardName,
        playToken,
      );
      setSavedUsername(response.saved.username);
      setSaveMessage(`On the leaderboard as ${response.saved.username}.`);
    } catch (error) {
      // Clear the guard so a name the server refused can be replaced by another.
      filedNameRef.current = null;
      setSaveErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not save your score to the leaderboard.",
      );
    }
  };

  const handleSubmitGuess = async () => {
    if (!sessionId || !currentRoundData || gameState !== "guessing") {
      return;
    }

    setGameState("submitting");
    setErrorMessage(null);

    try {
      const result = await submitGuessRequest(sessionId, guessLocation, playToken);
      setCurrentResult(result);
      setScores((existing) => [...existing, result]);
      setGameState("results");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to submit guess.";
      setErrorMessage(message);
      setGameState("error");
    }
  };

  const handleNextRound = async () => {
    // Only from the results screen. While "advancing" the result card is still
    // showing, and a second press must not start a second fetch.
    if (!sessionId || !currentResult || gameState !== "results") {
      return;
    }

    if (currentResult.isLastRound) {
      setGameState("summary");
      return;
    }

    // Fast path: the guess response already carried the next round, so the
    // transition needs no API call (and the hidden panorama has been loading it
    // behind the results). Still ping /next in the background so the server
    // restarts the round deadline now that the player is actually seeing the
    // round.
    const prefetched = currentResult.nextRound;
    if (prefetched) {
      void fetchNextRound(sessionId, playToken).catch(() => undefined);
      setCurrentRound(prefetched.currentRound);
      setTotalRounds(prefetched.totalRounds);
      setCurrentRoundData(prefetched.round);
      setGuessLocation(null);
      setCurrentResult(null);
      setTimeLimit(prefetched.timeLimit);
      setGameState("guessing");
      return;
    }

    // Not "loading": that state unmounts the stage, which would build a new map
    // and panorama for the next round, and Google bills each one.
    setGameState("advancing");
    setErrorMessage(null);

    try {
      const response = await fetchNextRound(sessionId, playToken);
      if ("gameFinished" in response && response.gameFinished) {
        const summaryResponse = response as SummaryResponse;
        setScores(summaryResponse.summary.rounds);
        setGameState("summary");
        return;
      }

      const nextRound = response as NextRoundResponse;
      setCurrentRound(nextRound.currentRound);
      setTotalRounds(nextRound.totalRounds);
      setCurrentRoundData(nextRound.round);
      setGuessLocation(null);
      setCurrentResult(null);
      setTimeLimit(nextRound.timeLimit);
      setGameState("guessing");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to load the next round.";
      setErrorMessage(message);
      setGameState("error");
    }
  };

  const isPlaying = gameState === "guessing" || gameState === "submitting";
  const inResults = gameState === "results" || gameState === "advancing";
  // Guessing, submitting, and results all share one mounted stage so the map
  // and the panorama are each built once per game rather than once per round.
  // Google bills every map and every panorama the page constructs, so this is
  // what keeps a game at one of each (the daily game limit assumes it).
  const inStage = (isPlaying || inResults) && currentRoundData !== null;
  // What the one panorama shows. While a result is on screen it is already
  // turned to the next round, when the guess response carried it, so that round
  // opens on imagery that loaded behind the results.
  const panoramaRound =
    inResults && currentResult?.nextRound
      ? currentResult.nextRound.round
      : currentRoundData;
  const maxTotal = totalRounds * MAX_ROUND_SCORE;
  const bestRound = scores.reduce((best, r) => Math.max(best, r.score), 0);

  // The one map is fed the live pin while playing, and the scored
  // guess-vs-actual pair while showing results.
  const mapGuessLocation = isPlaying
    ? guessLocation
    : (currentResult?.guessLocation ?? null);
  const mapActualLocation = isPlaying
    ? null
    : (currentResult?.actualLocation ?? null);
  // Only while a result is on screen. During play there is no line to label and
  // no answer to be a distance from.
  const mapDistanceKm = isPlaying ? null : (currentResult?.distance ?? null);

  return (
    <>
      {/* ── In-game stage: one persistent map shared by guessing and results ── */}
      {inStage && (
        <section
          data-testid="game-stage"
          className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-4 lg:px-6"
        >
          <div
            className={cn(
              "relative",
              isPlaying
                ? "lg:h-[calc(100dvh-8rem)] lg:min-h-[560px]"
                : "lg:grid lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-5",
            )}
          >
            {/* Panorama: fills the stage while playing. During results it stays
                mounted but hidden: out of the flow, so the results do not move
                down, yet still sized, so the next round's imagery can load
                behind them. `inert` keeps it out of clicks and screen readers
                whatever inline styles Google puts on its own elements, and the
                opacity does the same for anything Google marks visible. */}
            <div
              inert={inResults}
              className={cn(
                "relative h-[46vh] min-h-[300px] w-full lg:absolute lg:inset-0 lg:h-full",
                inResults &&
                  "pointer-events-none invisible absolute inset-x-0 top-0 opacity-0",
              )}
            >
              {panoramaRound && (
                <GamePanorama
                  panoId={panoramaRound.panoId}
                  heading={panoramaRound.heading}
                  pitch={panoramaRound.pitch}
                  zoom={panoramaRound.zoom}
                />
              )}
            </div>

            {/* HUD */}
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 z-20 p-3 sm:p-4",
                inResults && "hidden",
              )}
            >
              {isPlaying && (
                <GameHUD
                  currentRound={currentRound}
                  totalRounds={totalRounds}
                  scores={scores}
                  badgeSlot={
                    mode === "daily" ? (
                      <span className="pointer-events-auto inline-flex items-center rounded-full bg-toronto-red px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-elevated">
                        Daily
                      </span>
                    ) : mode === "challenge" ? (
                      <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-toronto-gold px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] text-toronto-navy shadow-elevated">
                        <Swords className="size-3.5" />
                        Challenge
                      </span>
                    ) : undefined
                  }
                  timerSlot={
                    <RoundCountdown
                      timeLimit={timeLimit}
                      roundKey={currentRound}
                      paused={gameState !== "guessing"}
                      onExpire={() => void handleSubmitGuess()}
                    />
                  }
                />
              )}
            </div>

            {/* Result card: grid column one during results */}
            <div
              data-testid="round-result"
              className={cn("mt-3 lg:mt-0", !inResults && "hidden")}
            >
              {inResults && currentResult && (
                <RoundResultCard
                  guessLocation={currentResult.guessLocation}
                  score={currentResult.score}
                  distance={currentResult.distance}
                  onNextRound={() => void handleNextRound()}
                  isLastRound={currentResult.isLastRound}
                  roundNumber={currentResult.roundNumber}
                  totalRounds={totalRounds}
                  rejectedLate={currentResult.guessRejectedLate ?? false}
                />
              )}
            </div>

            {/* The single, persistent map: floating guess panel while playing,
                comparison map (grid column two) during results. */}
            <div
              className={cn(
                "z-20",
                isPlaying
                  ? "relative mt-3 lg:absolute lg:bottom-4 lg:right-4 lg:mt-0 lg:w-[360px] xl:w-[400px]"
                  : "relative mt-3 lg:mt-0",
              )}
            >
              <div
                className={cn(
                  "pointer-events-auto overflow-hidden rounded-2xl",
                  isPlaying
                    ? "glass-strong flex h-[48vh] min-h-[340px] flex-col shadow-elevated lg:h-[clamp(360px,46vh,520px)]"
                    : "surface-card lg:h-full",
                )}
              >
                {/* Guess header (guessing only) */}
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 px-3.5 pt-3",
                    inResults && "hidden",
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    <MapPin className="size-3.5 text-toronto-red" />
                    Your guess
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium transition-colors",
                      guessLocation ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {guessLocation ? "Pin placed" : "Tap the map"}
                  </span>
                </div>

                {/* Map canvas (shared instance) */}
                <div
                  className={cn(
                    "p-2.5",
                    isPlaying
                      ? "min-h-[240px] flex-1"
                      : "h-[320px] sm:h-[380px] lg:h-full lg:min-h-[460px]",
                  )}
                >
                  <GameMap
                    onMapClick={handleMapClick}
                    guessLocation={mapGuessLocation}
                    actualLocation={mapActualLocation}
                    guessDistanceKm={mapDistanceKm}
                    isGuessing={isPlaying}
                    viewResetKey={currentRound}
                  />
                </div>

                {/* Submit (guessing only) */}
                <div className={cn("px-2.5 pb-2.5", inResults && "hidden")}>
                  <Button
                    data-testid="submit-guess"
                    onClick={() => void handleSubmitGuess()}
                    disabled={!guessLocation || gameState === "submitting"}
                    size="lg"
                    className="w-full rounded-xl shadow-glow"
                  >
                    <Crosshair className="size-4" />
                    {gameState === "submitting"
                      ? "Submitting…"
                      : guessLocation
                        ? "Submit guess"
                        : "Place a pin to guess"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── loading / error / summary share a centered container ── */}
      {!inStage && (
        <section className="container py-8 sm:py-10">
          {gameState === "loading" && (
            <div className="mx-auto max-w-xl">
              <LoadingScreen
                title="Loading round…"
                description="Preparing Toronto Street View and map data."
              />
            </div>
          )}

          {gameState === "error" && (
            <div className="mx-auto max-w-xl">
              <ErrorCard
                message={errorMessage ?? "The game could not continue."}
                onRetry={() => void startGame()}
                retryLabel="Try again"
              />
            </div>
          )}

          {gameState === "play-limit" && (
            <PlayLimitScreen resetsAt={playLimitResetsAt} />
          )}

          {/* Already had today's attempt. Its own screen rather than an error,
              because nothing failed, and it points at the two things still worth
              doing rather than leaving a dead end. */}
          {gameState === "daily-used" && (
            <div className="mx-auto max-w-xl">
              <EmptyState
                icon={CalendarCheck}
                title="You have already played today's challenge"
                description="The daily gives everyone the same five locations, so it is one attempt each. A new one is dealt at midnight in Toronto."
                action={
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button asChild size="lg" className="rounded-xl">
                      <Link href="/game">
                        <Play className="size-4" />
                        Play a classic round
                      </Link>
                    </Button>
                    <Button
                      asChild
                      size="lg"
                      variant="outline"
                      className="rounded-xl"
                    >
                      <Link href="/leaderboard?board=challenge">
                        <Trophy className="size-4" />
                        Today&rsquo;s daily board
                      </Link>
                    </Button>
                  </div>
                }
              />
            </div>
          )}

          {gameState === "summary" && (
            <div className="mx-auto max-w-3xl">
              {/* Hero */}
              <div className="surface-card relative animate-fade-up overflow-hidden rounded-3xl px-6 py-10 text-center sm:px-10">
                <div
                  className="absolute inset-0 -z-10 bg-grid-fade"
                  aria-hidden="true"
                />
                <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                  {mode === "challenge" ? (
                    <Swords className="size-3.5" />
                  ) : (
                    <Flag className="size-3.5" />
                  )}
                  {mode === "daily" && challengeDate
                    ? `Daily challenge · ${challengeDate}`
                    : mode === "challenge" && challengeCode
                      ? `Challenge · ${challengeCode}`
                      : "Game complete"}
                </span>
                <p className="mt-6 text-sm text-muted-foreground">
                  Final score
                </p>
                <p className="mt-1 flex items-baseline justify-center gap-2">
                  <span className="text-6xl font-bold tracking-tight tabular sm:text-7xl">
                    <CountUp value={totalScore} />
                  </span>
                  <span className="text-xl font-medium text-muted-foreground">
                    / {maxTotal.toLocaleString("en-US")}
                  </span>
                </p>
                <p className="mt-4 text-sm text-muted-foreground">
                  Best round{" "}
                  <span className="font-semibold text-foreground tabular">
                    {bestRound.toLocaleString("en-US")}
                  </span>{" "}
                  · Leaderboard name{" "}
                  <span className="font-semibold text-foreground">
                    {savedUsername}
                  </span>
                </p>
                <div className="mt-5 flex justify-center">
                  <StreakBadge streak={streak} showBest />
                </div>
              </div>

              {/* ORDER IS THE POINT HERE.
                  Measured on production, on a real finished game: the leaderboard
                  name field sat 1.19 screens down on a 390px phone and 1.12 on
                  desktop, with Play again below it. Nothing a player could DO was
                  above the fold. 1403 of 1504 finished games are still called
                  "Guest NNNN", no challenge link has ever been created, and the
                  only account is a test one. So the cheap, high-value actions come
                  first now, and the two blocks that are informational (the round
                  breakdown) or ask for a commitment (the account) come after. */}
              {/* Save username. Guests only: a signed-in player's leaderboard
                  name is their account name, filed automatically above. */}
              {!hasAccount && (
                <div className="surface-card mt-5 animate-fade-up rounded-2xl p-6 delay-150 sm:p-7">
                  <div className="flex items-center gap-2">
                    <Save className="size-4 text-primary" />
                    <h3 className="text-sm font-semibold">
                      Save your name to the leaderboard
                    </h3>
                  </div>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={usernameInput}
                      onChange={(event) =>
                        handleUsernameChange(event.target.value)
                      }
                      placeholder={savedUsername}
                      maxLength={10}
                      aria-label="Leaderboard name"
                      className="sm:flex-1"
                    />
                    <Button
                      type="button"
                      onClick={() => void handleSaveScore()}
                      disabled={isSavingScore}
                      className="sm:min-w-[140px]"
                    >
                      {isSavingScore ? "Saving…" : "Save name"}
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Letters and numbers only, up to 10 characters.
                  </p>
                  {saveMessage && (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-success">
                      <Check className="size-4" />
                      {saveMessage}
                    </p>
                  )}
                  {saveErrorMessage && (
                    <p className="mt-2 text-sm font-medium text-destructive">
                      {saveErrorMessage}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
                <Button
                  onClick={() => void startGame()}
                  size="xl"
                  className="rounded-2xl shadow-glow"
                >
                  <RotateCcw className="size-5" />
                  Play again
                </Button>
                <ShareResults
                  totalScore={totalScore}
                  maxScore={maxTotal}
                  scores={scores}
                  mode={mode}
                  challengeDate={challengeDate}
                />
                {sessionId && (
                  <ChallengeFriend
                    sessionId={sessionId}
                    playToken={playToken}
                    totalScore={totalScore}
                    maxScore={maxTotal}
                  />
                )}
                <Button
                  asChild
                  size="xl"
                  variant="outline"
                  className="rounded-2xl"
                >
                  <Link href="/leaderboard">
                    <Trophy className="size-5" />
                    View leaderboard
                  </Link>
                </Button>
              </div>
              {/* Round breakdown */}
              <div className="surface-card mt-5 animate-fade-up rounded-2xl p-6 delay-75 sm:p-7">
                <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Round breakdown
                </h3>
                <ul className="mt-4 space-y-3">
                  {scores.map((round) => {
                    const pct = Math.max(
                      0,
                      Math.min(100, (round.score / MAX_ROUND_SCORE) * 100),
                    );
                    return (
                      <li
                        key={round.roundNumber}
                        className="flex items-center gap-4"
                      >
                        <span className="w-16 shrink-0 text-sm font-medium text-muted-foreground">
                          Round {round.roundNumber}
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-700 ease-spring",
                              tierBarColor(round.score),
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-28 shrink-0 text-right text-sm">
                          <span className="font-bold tabular">
                            {round.score.toLocaleString("en-US")}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {formatDistance(round.distance)}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Offer to keep the streak beyond this browser */}
              <SaveProgress
                onAccountChange={setHasAccount}
                onDisplayName={(displayName) =>
                  void syncLeaderboardName(displayName)
                }
                leaderboardStatus={
                  saveErrorMessage
                    ? { kind: "error", message: saveErrorMessage }
                    : saveMessage
                      ? { kind: "saved", message: saveMessage }
                      : null
                }
              />

            </div>
          )}
        </section>
      )}
    </>
  );
}

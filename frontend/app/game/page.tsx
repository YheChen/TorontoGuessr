"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Trophy,
  RotateCcw,
  CalendarCheck,
  Check,
  Flag,
  Crosshair,
  Play,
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
          className="mx-auto w-full max-w-[1600px] px-2 py-2 sm:px-4 lg:px-6"
        >
          <div
            className={cn(
              "relative",
              isPlaying
                ? "grid min-h-[482px] h-[calc(100dvh-5rem)] grid-rows-[minmax(214px,1.2fr)_minmax(260px,1fr)] gap-2 min-[540px]:max-lg:landscape:min-h-[260px] min-[540px]:max-lg:landscape:grid-cols-2 min-[540px]:max-lg:landscape:grid-rows-1 lg:block lg:min-h-[420px]"
                : "mx-auto grid max-w-7xl gap-3 min-[600px]:grid-cols-2 md:grid-cols-[minmax(0,390px)_1fr] md:gap-5 md:py-4",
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
                "w-full [&>div]:min-h-0 [&>div]:rounded-t-lg",
                inResults
                  ? "pointer-events-none invisible absolute inset-0 h-full opacity-0"
                  : "relative min-h-0 lg:absolute lg:inset-0",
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
                "pointer-events-none absolute inset-x-0 top-0 z-20 p-2 min-[540px]:max-lg:landscape:right-1/2 lg:p-4",
                inResults && "hidden",
              )}
            >
              {isPlaying && (
                <GameHUD
                  currentRound={currentRound}
                  totalRounds={totalRounds}
                  scores={scores}
                  mode={mode}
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
              className={cn("min-w-0", !inResults && "hidden")}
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
                  advancing={gameState === "advancing"}
                />
              )}
            </div>

            {/* The single, persistent map: floating guess panel while playing,
                comparison map (grid column two) during results. */}
            <div
              className={cn(
                "relative z-20 min-w-0",
                isPlaying &&
                  // bottom-8 keeps the panel clear of the strip along the bottom
                  // of Street View with Google's copyright and links.
                  "lg:absolute lg:right-4 lg:bottom-8 lg:w-[360px] xl:w-[400px]",
              )}
            >
              <div
                className={cn(
                  "flex flex-col gap-2",
                  isPlaying
                    ? "h-full lg:h-[clamp(300px,46dvh,520px)] lg:rounded-xl lg:bg-card lg:p-2 lg:shadow-lg"
                    : "h-[clamp(225px,calc(100dvh-25rem),440px)] min-[600px]:h-full min-[600px]:min-h-[clamp(270px,68dvh,780px)]",
                )}
              >
                <div className="min-h-0 flex-1 [&>div]:h-full [&>div]:min-h-0 [&>div]:rounded-t-lg">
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
                <div className={cn("shrink-0", inResults && "hidden")}>
                  <Button
                    data-testid="submit-guess"
                    onClick={() => void handleSubmitGuess()}
                    disabled={!guessLocation || gameState === "submitting"}
                    size="lg"
                    className="w-full px-3 disabled:bg-secondary disabled:text-secondary-foreground disabled:opacity-100"
                  >
                    <Crosshair className="size-4" />
                    {gameState === "submitting"
                      ? "Submitting…"
                      : guessLocation
                        ? "Submit guess"
                        : "Place a pin on the map"}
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
                description="Everyone gets one attempt at the same five locations. Come back at midnight Toronto time for a new challenge."
                action={
                  <div className="flex flex-wrap justify-center gap-3">
                    <Button asChild size="lg" className="px-4">
                      <a href="/game">
                        <Play className="size-4" />
                        Play classic
                      </a>
                    </Button>
                    <Button
                      asChild
                      size="lg"
                      variant="outline"
                      className="px-4"
                    >
                      <Link href="/leaderboard?board=challenge">
                        <Trophy className="size-4" />
                        Daily leaderboard
                      </Link>
                    </Button>
                  </div>
                }
              />
            </div>
          )}

          {gameState === "summary" && (
            <div className="mx-auto max-w-3xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold wrap-anywhere text-primary">
                  <Flag aria-hidden="true" className="size-4 shrink-0" />
                  {mode === "daily" && challengeDate
                    ? `Daily challenge · ${challengeDate}`
                    : mode === "challenge" && challengeCode
                      ? `Challenge · ${challengeCode}`
                      : "Game complete"}
                </p>
                <StreakBadge streak={streak} showBest />
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                <h1 className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-muted-foreground">
                    Final score
                  </span>
                  <span className="text-5xl font-bold tracking-tight tabular sm:text-7xl">
                    {totalScore.toLocaleString("en-US")}
                    <span className="ml-2 text-xl font-medium text-muted-foreground sm:text-2xl">
                      / {maxTotal.toLocaleString("en-US")}
                    </span>
                  </span>
                </h1>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground sm:flex-col sm:pb-1 sm:text-right">
                  <span>
                    Best round{" "}
                    <strong className="font-semibold text-foreground tabular">
                      {bestRound.toLocaleString("en-US")} pts
                    </strong>
                  </span>
                  <span>
                    Playing as{" "}
                    <strong className="font-semibold text-foreground">
                      {savedUsername}
                    </strong>
                  </span>
                </p>
              </div>

              {/* Keep the guest name and replay actions above the breakdown. */}
              {!hasAccount && (
                <form
                  className="mt-6 border-t border-border pt-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!isSavingScore && usernameInput) void handleSaveScore();
                  }}
                >
                  <label htmlFor="leaderboard-name" className="text-sm font-semibold">
                    Leaderboard name
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    <Input
                      id="leaderboard-name"
                      value={usernameInput}
                      onChange={(event) => handleUsernameChange(event.target.value)}
                      placeholder={savedUsername}
                      maxLength={10}
                      aria-describedby="name-hint"
                      className="min-w-0 flex-1"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={isSavingScore || !usernameInput}
                      className="shrink-0 sm:min-w-32"
                    >
                      {isSavingScore ? "Saving…" : "Save name"}
                    </Button>
                  </div>
                  <p id="name-hint" className="mt-2 text-xs text-muted-foreground">
                    Up to 10 letters or numbers.
                  </p>
                  {saveMessage && (
                    <p role="status" className="mt-2 flex items-center gap-1.5 text-sm text-success">
                      <Check aria-hidden="true" className="size-4" />
                      {saveMessage}
                    </p>
                  )}
                  {saveErrorMessage && (
                    <p role="alert" className="mt-2 text-sm text-destructive">
                      {saveErrorMessage}
                    </p>
                  )}
                </form>
              )}

              <div className="mt-6 grid grid-cols-2 items-start gap-2 md:grid-cols-4">
                {mode === "daily" ? (
                  <Button asChild className="h-11 px-2">
                    {/* A full navigation resets this page's daily game state. */}
                    <a href="/game">
                      <Play aria-hidden="true" />
                      Play classic
                    </a>
                  </Button>
                ) : (
                  <Button onClick={() => void startGame()} className="h-11 px-2">
                    <RotateCcw aria-hidden="true" />
                    Play again
                  </Button>
                )}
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
                <Button asChild variant="outline" className="h-11 px-2">
                  <Link href={mode === "daily" ? "/leaderboard?board=challenge" : "/leaderboard"}>
                    <Trophy aria-hidden="true" className="hidden min-[400px]:block" />
                    Leaderboard
                  </Link>
                </Button>
              </div>

              <div className="mt-8 border-t border-border pt-6">
                <h2 className="text-xl font-semibold tracking-tight">
                  Round breakdown
                </h2>
                <ol className="mt-3 divide-y divide-border">
                  {scores.map((round) => (
                    <li
                      key={round.roundNumber}
                      className="grid grid-cols-[auto_1fr_4.75rem_3rem] items-center gap-3 py-3 text-sm tabular sm:gap-5"
                    >
                      <span>Round {round.roundNumber}</span>
                      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-xs bg-border">
                        <div
                          className="h-full bg-foreground"
                          style={{ width: `${(round.score / MAX_ROUND_SCORE) * 100}%` }}
                        />
                      </div>
                      <span className="text-right text-muted-foreground">
                        {formatDistance(round.distance)}
                      </span>
                      <span className="text-right font-semibold">
                        {round.score.toLocaleString("en-US")}
                        <span className="sr-only"> points</span>
                      </span>
                    </li>
                  ))}
                </ol>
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

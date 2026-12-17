"use client";

import { ArrowRight, Flag, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDistance } from "@/lib/format-distance";

interface RoundResultCardProps {
  guessLocation: { lat: number; lng: number } | null;
  score: number;
  distance: number | null;
  onNextRound: () => void;
  isLastRound: boolean;
  roundNumber: number;
  totalRounds: number;
  rejectedLate: boolean;
  advancing: boolean;
}

const MAX_SCORE = 5000;

function getVerdict(score: number, hasGuess: boolean): string {
  if (!hasGuess) return "Out of time";
  if (score === MAX_SCORE) return "Perfect guess!";
  if (score >= 4000) return "Right on target";
  if (score >= 2500) return "Great guess";
  if (score >= 1000) return "Good effort";
  return "Off course";
}

/** Keep the comparison map outside this panel so every round reuses it. */
export function RoundResultCard({
  guessLocation,
  score,
  distance,
  onNextRound,
  isLastRound,
  roundNumber,
  totalRounds,
  rejectedLate,
  advancing,
}: RoundResultCardProps) {
  const hasGuess = guessLocation !== null;

  return (
    <div className="flex h-full flex-col justify-center px-1 py-1 sm:py-3 lg:px-6 lg:py-8">
      <div aria-live="polite" aria-atomic="true">
        <p className="text-sm font-medium text-muted-foreground">
          Round {roundNumber} of {totalRounds}
        </p>
        <h1 className="mt-1 text-[clamp(1.5rem,7.5vw,1.875rem)] font-bold leading-tight tracking-tight lg:text-4xl">
          {getVerdict(score, hasGuess)}
        </h1>
        <dl className="my-3 flex flex-wrap gap-x-6 gap-y-2 border-y border-border py-3 tabular sm:my-4 sm:py-4 lg:my-7 lg:py-6">
          <div>
            <dt className="text-sm text-muted-foreground">Points</dt>
            <dd className="mt-1 text-2xl font-bold tracking-tight lg:text-3xl">
              {score.toLocaleString("en-US")}
              <span className="text-sm font-medium text-muted-foreground">
                {" "}
                / {MAX_SCORE.toLocaleString("en-US")}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Distance</dt>
            <dd className="mt-1 text-2xl font-bold tracking-tight lg:text-3xl">
              {formatDistance(distance)}
            </dd>
          </div>
        </dl>
        {rejectedLate && (
          <p className="mb-4 text-sm text-destructive">
            Your pin arrived after the timer expired, so it didn’t count.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {hasGuess && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin aria-hidden="true" className="size-4 text-toronto-red" />
            Your guess
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <MapPin aria-hidden="true" className="size-4 text-success" />
          Actual location
        </span>
      </div>

      <Button
        onClick={onNextRound}
        disabled={advancing}
        size="lg"
        className="mt-3 w-full sm:mt-5 lg:mt-8"
      >
        {advancing ? (
          "Loading next round…"
        ) : isLastRound ? (
          <>
            <Flag aria-hidden="true" />
            See final results
          </>
        ) : (
          <>
            Next round
            <ArrowRight aria-hidden="true" />
          </>
        )}
      </Button>
    </div>
  );
}

import type { ReactNode } from "react";
import type { GameMode } from "@/lib/types";
import { cn } from "@/lib/utils";

interface GameHUDProps {
  currentRound: number;
  totalRounds: number;
  scores: Array<{ score: number }>;
  mode: GameMode;
  timerSlot: ReactNode;
}

export function GameHUD({
  currentRound,
  totalRounds,
  scores,
  mode,
  timerSlot,
}: GameHUDProps) {
  const totalScore = scores.reduce((sum, round) => sum + round.score, 0);

  return (
    <div className="flex items-start justify-between gap-2">
      <div className="rounded-lg bg-card px-3 py-2 text-card-foreground shadow-sm">
        <h1 className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold tabular lg:text-sm">
          {mode !== "classic" && (
            <span className="hidden text-primary lg:inline">
              {mode === "daily" ? "Daily" : "Challenge"}
            </span>
          )}
          <span>
            Round {currentRound}{" "}
            <span className="text-muted-foreground">/ {totalRounds}</span>
          </span>
          <span className="border-l border-border pl-2">
            {totalScore.toLocaleString("en-US")} pts
          </span>
        </h1>
        <div className="mt-1.5 flex gap-1" aria-hidden="true">
          {Array.from({ length: totalRounds }, (_, index) => (
            <span
              key={index}
              className={cn(
                "h-1 flex-1 rounded-xs",
                index < currentRound - 1
                  ? "bg-foreground"
                  : index === currentRound - 1
                    ? "bg-primary"
                    : "bg-border",
              )}
            />
          ))}
        </div>
        {mode !== "classic" && (
          <p className="mt-1 text-xs font-medium text-primary lg:hidden">
            {mode === "daily" ? "Daily" : "Challenge"}
          </p>
        )}
      </div>
      {timerSlot}
    </div>
  );
}

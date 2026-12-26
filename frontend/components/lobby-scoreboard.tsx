"use client";

import { Check, Crown, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistance } from "@/lib/format-distance";
import { playerColor, rankPlayers } from "@/lib/lobby-client";
import type { LobbyPlayerState } from "@/lib/types";

interface LobbyScoreboardProps {
  players: LobbyPlayerState[];
  hostPlayerId: string;
  youPlayerId: string | null;
  /** Colour index per player id, so pins and rows always match. */
  colorIndex: Map<string, number>;
  /** After a reveal, show this round's score and distance per player. */
  showRoundDetail: boolean;
  /** Before a reveal, show who has locked in a guess. */
  showGuessStatus: boolean;
  waiting?: boolean;
}

export function LobbyScoreboard({
  players,
  hostPlayerId,
  youPlayerId,
  colorIndex,
  showRoundDetail,
  showGuessStatus,
  waiting = false,
}: LobbyScoreboardProps) {
  const ranked = waiting ? players : rankPlayers(players);

  return (
    <ul className="divide-y border-y">
      {ranked.map((player, index) => {
        const isYou = player.playerId === youPlayerId;
        const color = playerColor(colorIndex.get(player.playerId) ?? index);
        const rank = ranked.findIndex((p) => p.totalScore === player.totalScore) + 1;
        return (
          <li
            key={player.playerId}
            className="flex items-center gap-2 py-3 text-sm sm:gap-3"
          >
            {!waiting && (
              <span className="w-4 shrink-0 text-muted-foreground tabular">
                {rank}
              </span>
            )}
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold" title={player.displayName}>
                  {player.displayName}
                </span>
                {isYou && (
                  <span className="shrink-0 text-xs font-medium text-primary">You</span>
                )}
                {player.playerId === hostPlayerId && (
                  <Crown className="size-3.5 shrink-0 text-medal-gold" role="img" aria-label="Host" />
                )}
                {!player.isConnected && (
                  <WifiOff className="size-3.5 shrink-0 text-muted-foreground" role="img" aria-label="Disconnected" />
                )}
              </div>
              {showGuessStatus && (
                <span
                  className={cn(
                    "mt-0.5 flex items-center gap-1 text-xs",
                    player.hasGuessed ? "text-success" : "text-muted-foreground",
                  )}
                >
                  {player.hasGuessed ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      Locked in
                    </>
                  ) : player.isConnected ? "Guessing" : "Disconnected"}
                </span>
              )}
              {showRoundDetail && (
                <div className="mt-0.5 text-xs text-muted-foreground tabular">
                  +{(player.roundScore ?? 0).toLocaleString("en-US")} pts
                  <span className="ml-2">{formatDistance(player.roundDistance)}</span>
                </div>
              )}
            </div>
            {!waiting && (
              <span className="shrink-0 font-semibold tabular">
                {player.totalScore.toLocaleString("en-US")}
                <span className="sr-only"> points</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import { useState } from "react";
import { Check, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createChallenge } from "@/lib/api";
import { buildChallengeUrl } from "@/lib/game-params";

interface ChallengeFriendProps {
  sessionId: string;
  /** Proof this game is ours. The backend refuses to snapshot anyone else's. */
  playToken: string | null;
  totalScore: number;
  maxScore: number;
}

/**
 * Turns the finished game into a shareable link that replays the exact same
 * five locations, so a friend's score is directly comparable.
 */
export function ChallengeFriend({
  sessionId,
  playToken,
  totalScore,
  maxScore,
}: ChallengeFriendProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChallenge = async () => {
    setIsCreating(true);
    setErrorMessage(null);
    setLink(null);

    try {
      const { code } = await createChallenge(sessionId, playToken);
      const url = buildChallengeUrl(window.location.origin, code);
      const text = [
        `I scored ${totalScore.toLocaleString("en-US")} / ${maxScore.toLocaleString("en-US")} on TorontoGuessr.`,
        "Same five locations. Beat me:",
        url,
      ].join("\n");

      // Prefer the native share sheet, falling back to the clipboard.
      if (navigator.share) {
        try {
          await navigator.share({ title: "TorontoGuessr challenge", text });
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
        }
      }

      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } catch {
        setLink(url);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not create a challenge link.";
      setErrorMessage(message);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="min-w-0">
      <Button
        type="button"
        onClick={() => void handleChallenge()}
        disabled={isCreating}
        aria-live="polite"
        variant="outline"
        className="h-11 w-full px-2 max-[360px]:text-[13px]"
      >
        {copied ? (
          <>
            <Check aria-hidden="true" className="text-success" />
            Link copied
          </>
        ) : (
          <>
            <Users aria-hidden="true" className="hidden min-[420px]:block" />
            {isCreating ? "Creating…" : "Challenge a friend"}
          </>
        )}
      </Button>
      {link && (
        <label className="mt-2 block text-xs text-muted-foreground">
          Copy your challenge link
          <input
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1 w-full rounded-md border border-input bg-card p-2 text-sm"
          />
        </label>
      )}
      {errorMessage && (
        <p role="alert" className="mt-2 text-xs wrap-anywhere text-destructive">{errorMessage}</p>
      )}
    </div>
  );
}

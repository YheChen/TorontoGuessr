"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildShareText } from "@/lib/share-text";
import type { GameMode, RoundSummary } from "@/lib/types";

interface ShareResultsProps {
  totalScore: number;
  maxScore: number;
  // Only the per-round score is used, via buildShareText. Narrowed from
  // GuessResponse because the summary route no longer returns answer
  // coordinates and this component never needed them.
  scores: RoundSummary[];
  mode: GameMode;
  challengeDate: string | null;
}

/** Copies (or natively shares) a Wordle-style summary of the finished game. */
export function ShareResults(props: ShareResultsProps) {
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState<string | null>(null);

  const handleShare = async () => {
    const text = buildShareText(props);
    setManualCopy(null);

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setManualCopy(text);
    }
  };

  return (
    <div className="min-w-0">
      <Button
        type="button"
        variant="outline"
        onClick={() => void handleShare()}
        className="h-11 w-full px-2"
        aria-live="polite"
      >
        {copied ? (
          <>
            <Check aria-hidden="true" className="text-success" />
            Copied
          </>
        ) : (
          <>
            <Share2 aria-hidden="true" />
            Share result
          </>
        )}
      </Button>
      {manualCopy && (
        <label className="mt-2 block text-xs text-muted-foreground">
          Copy your result
          <textarea
            readOnly
            rows={4}
            value={manualCopy}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1 w-full rounded-md border border-input bg-card p-2 text-sm"
          />
        </label>
      )}
    </div>
  );
}

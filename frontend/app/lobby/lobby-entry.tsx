"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createLobby, joinLobby } from "@/lib/api";
import { writeLobbyToken } from "@/lib/lobby-client";

/** Letters and digits only, matching the leaderboard name rules. */
function sanitizeName(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, "").slice(0, 10);
}

/** The join code alphabet, uppercased; separators are stripped as you type. */
function sanitizeCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .slice(0, 6);
}

export function LobbyEntry() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleCreate = async () => {
    setBusy("create");
    setCreateError(null);
    setJoinError(null);
    try {
      const lobby = await createLobby(displayName);
      writeLobbyToken(lobby.joinCode, lobby.playerToken);
      router.push(`/lobby/${lobby.joinCode}`);
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Could not create a lobby.",
      );
      setBusy(null);
    }
  };

  const handleJoin = async () => {
    if (busy) return;
    setCreateError(null);
    if (joinCode.length !== 6) {
      setJoinError("Enter the six-character code from your host.");
      return;
    }

    setBusy("join");
    setJoinError(null);
    try {
      const joined = await joinLobby(joinCode, displayName);
      writeLobbyToken(joinCode, joined.playerToken);
      router.push(`/lobby/${joinCode}`);
    } catch (error) {
      setJoinError(
        error instanceof Error ? error.message : "Could not join that lobby.",
      );
      setBusy(null);
    }
  };

  return (
    <section className="container grid max-w-5xl items-start gap-8 py-10 sm:py-14 md:grid-cols-2 md:gap-12 lg:gap-20">
      <div>
        <div
          aria-hidden="true"
          className="print-art mb-4 hidden size-24 bg-[url(/game-links.webp)] bg-[length:300%_100%] bg-center md:block"
        />
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Play with friends
        </h1>
        <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted-foreground">
          Explore the same Toronto streets at the same time. Each round, the
          closest guess wins the most points.
        </p>
        <dl className="mt-6 flex max-w-sm divide-x border-y py-4 sm:mt-8">
          {[
            ["Players", "Up to 8"],
            ["Rounds", "5"],
            ["Per round", "60 sec"],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex flex-1 flex-col gap-1 px-3 first:pl-0 last:pr-0 sm:px-5"
            >
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="order-first text-lg font-semibold tabular">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="rounded-lg border bg-card p-5 sm:p-7">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <label htmlFor="lobby-name" className="text-sm font-semibold">
            Your name{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </label>
          <Input
            id="lobby-name"
            autoComplete="nickname"
            aria-describedby="name-hint"
            value={displayName}
            onChange={(event) => {
              setDisplayName(sanitizeName(event.target.value));
              setCreateError(null);
              setJoinError(null);
            }}
            placeholder="Guest"
            maxLength={10}
            disabled={busy !== null}
            className="mt-2 h-11"
          />
          <p id="name-hint" className="mt-2 text-sm text-muted-foreground">
            Up to 10 letters or numbers. Leave blank to play as a guest.
          </p>
          <Button
            type="submit"
            disabled={busy !== null}
            size="lg"
            className="mt-5 w-full"
          >
            <Plus aria-hidden="true" />
            {busy === "create" ? "Creating lobby…" : "Create a lobby"}
          </Button>
          {createError && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {createError}
            </p>
          )}
        </form>
        <form
          className="mt-6 border-t pt-5"
          onSubmit={(event) => {
            event.preventDefault();
            void handleJoin();
          }}
        >
          <label htmlFor="lobby-code" className="text-sm font-semibold">
            Join with a lobby code
          </label>
          <div className="mt-2 flex gap-2">
            <Input
              id="lobby-code"
              value={joinCode}
              onChange={(event) => {
                setJoinCode(sanitizeCode(event.target.value));
                setJoinError(null);
              }}
              placeholder="ABC234"
              aria-invalid={Boolean(joinError)}
              aria-describedby={joinError ? "code-error" : undefined}
              disabled={busy !== null}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="h-11 min-w-0 flex-1 font-mono tracking-[0.15em] md:text-base"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={busy !== null}
              size="lg"
              className="px-4 sm:px-6"
            >
              {busy === "join" ? "Joining…" : "Join"}
            </Button>
          </div>
          {joinError && (
            <p
              id="code-error"
              role="alert"
              className="mt-3 text-sm text-destructive"
            >
              {joinError}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}

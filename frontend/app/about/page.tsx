import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { AdSlot } from "@/components/site/ad-slot";
import { PlayButton } from "@/components/site/play-button";

export const metadata: Metadata = {
  title: "About",
  description:
    "How to play TorontoGuessr, how distance affects your score and where to look for clues in downtown Toronto.",
};

const scores = [
  ["100 m or less", "5,000"],
  ["500 m", "4,310"],
  ["1 km", "2,762"],
  ["2 km", "1,085"],
  ["5 km", "200"],
];

const modes = [
  [
    "Classic",
    "Start with five random locations. When you finish, share your game link so a friend can try the very same streets.",
  ],
  [
    "Daily challenge",
    "Everyone gets the same five locations and one attempt. Starting the game uses your attempt. A new challenge opens at midnight in Toronto.",
  ],
  [
    "Multiplayer",
    "Invite up to seven friends with a lobby code or link. Everyone plays at once. After each round you can compare pins and scores.",
  ],
];

export default function About() {
  return (
    <article className="container max-w-5xl py-10 sm:py-14">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
        About TorontoGuessr
      </h1>
      <p className="mt-4 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground">
        TorontoGuessr is a free geography game set on the streets of downtown
        Toronto. You can play as a guest or sign in to keep a history of your
        games.
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-6">
        <PlayButton href="/game" size="lg">
          <Play aria-hidden="true" className="fill-current" /> Play now
        </PlayButton>
        <Link
          href="/leaderboard"
          className="inline-flex items-center gap-2 text-sm font-semibold hover:text-primary"
        >
          Leaderboard <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      <div className="mt-10 grid gap-10 border-y py-10 md:grid-cols-2 md:gap-16">
        <section>
          <h2 className="font-display text-3xl font-bold tracking-tight">
            A round in Toronto
          </h2>
          <div className="mt-4 space-y-4 leading-relaxed text-muted-foreground">
            <p>
              You have 60 seconds to work out where you are in Google Street
              View. Pan and zoom to find clues. A streetcar route number can
              narrow down the street. A shopfront might give you the block.
            </p>
            <p>
              Tap the map to drop a pin, then submit your guess. You can move
              the pin until you submit. When time runs out, your last pin
              counts. If you haven’t placed one, the round scores zero.
            </p>
          </div>
        </section>
        <section>
          <h2 className="font-display text-3xl font-bold tracking-tight">
            Scoring
          </h2>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            The closer your pin, the more you score. Five perfect rounds earn
            25,000 points.
          </p>
          <table className="mt-5 w-full text-left text-sm">
            <caption className="sr-only">
              Example scores by distance from the actual location
            </caption>
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="pb-2 font-medium">
                  Distance away
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Points
                </th>
              </tr>
            </thead>
            <tbody>
              {scores.map(([distance, score]) => (
                <tr key={distance} className="border-t">
                  <th scope="row" className="py-2 font-normal">
                    {distance}
                  </th>
                  <td className="text-right font-semibold tabular">{score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="py-10">
        <h2 className="font-display text-3xl font-bold tracking-tight">
          Ways to play
        </h2>
        <dl className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-8">
          {modes.map(([mode, detail]) => (
            <div key={mode}>
              <dt className="font-bold">{mode}</dt>
              <dd className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                {detail}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="border-t pt-8 text-sm leading-relaxed text-muted-foreground">
        <p className="max-w-2xl">
          Built in Toronto by{" "}
          <a
            href="https://github.com/YheChen"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Yanzhen Chen
          </a>{" "}
          with Next.js, Google Maps, Street View and Supabase. You can explore
          the{" "}
          <a
            href="https://github.com/YheChen/TorontoGuessr"
            className="font-medium text-foreground underline underline-offset-4"
          >
            source code on GitHub
          </a>
          .
        </p>
        <p className="mt-4 max-w-2xl">
          This is an independent fan and city trivia project. It is not
          affiliated with, endorsed by, or sponsored by GeoGuessr AB, Google LLC,
          or the City of Toronto.
        </p>
      </section>
      <AdSlot slot="content" className="mt-10" />
    </article>
  );
}

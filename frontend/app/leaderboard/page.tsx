import { Suspense } from "react";
import { AdSlot } from "@/components/site/ad-slot";
import { LoadingScreen } from "@/components/site/states";
import { SelectedBoard } from "./selected-board";

export const metadata = {
  title: "Leaderboard",
  description:
    "Compare top TorontoGuessr scores in classic games and the daily challenge.",
};

export default function Leaderboard() {
  return (
    <section className="container max-w-5xl py-10 sm:py-14">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
        Leaderboard
      </h1>
      <Suspense
        fallback={<LoadingScreen title="Loading scores…" className="mt-8" />}
      >
        <SelectedBoard />
      </Suspense>
      <AdSlot slot="content" className="mt-12" />
    </section>
  );
}

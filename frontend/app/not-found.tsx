import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayButton } from "@/components/site/play-button";

export default function NotFound() {
  return (
    <section className="container flex max-w-2xl flex-1 flex-col items-center justify-center py-16 text-center">
      <p className="font-mono text-sm font-semibold text-primary">404</p>
      <h1 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">
        This street is off the map
      </h1>
      <p className="mt-4 text-muted-foreground">
        We couldn’t find the page you were looking for.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/"><ArrowLeft aria-hidden="true" /> Back home</Link>
        </Button>
        <PlayButton href="/game" size="lg" variant="outline">
          Play a game
        </PlayButton>
      </div>
    </section>
  );
}

import Link from "next/link";
import { Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPlayLimitReset } from "@/lib/play-limit";

/**
 * What /game shows when the backend refuses a new game because today's games
 * are used up. Shaped like the paused screen, because it is the same kind of
 * news: nothing is broken, play is just not available right now. Rendered
 * inside the game page's own container, so it brings no section of its own.
 */
export function PlayLimitScreen({ resetsAt }: { resetsAt: string | null }) {
  return (
    <div data-testid="play-limit" className="max-w-xl py-8 sm:py-14">
      <Hourglass aria-hidden="true" className="size-8 text-toronto-gold" />
      <h1 className="mt-4 text-balance text-3xl font-bold tracking-tight sm:text-4xl">
        That&rsquo;s all the games for today
      </h1>
      <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">
        TorontoGuessr runs on Google Street View, which is only free up to a
        monthly limit, so there is a daily cap on games shared by every player.
        Today&rsquo;s games are used up. New games open at{" "}
        {formatPlayLimitReset(resetsAt)} Toronto time. The leaderboard and stats
        still work.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg" className="rounded-xl">
          <Link href="/leaderboard">See the leaderboard</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="rounded-xl">
          <Link href="/">Back to the home page</Link>
        </Button>
      </div>
    </div>
  );
}

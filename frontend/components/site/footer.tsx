import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/site/brand-mark";
import { ADS_ENABLED } from "@/lib/ads";
import { PLAY_PAUSED } from "@/lib/play-status";

export function Footer() {
  return (
    <footer className="mt-auto border-t">
      <div className="container flex flex-col gap-5 pt-8 pb-5 text-sm sm:pt-10 lg:flex-row lg:items-center lg:justify-between">
        <Link href="/" className="flex w-fit" aria-label="TorontoGuessr home">
          <BrandMark className="text-lg" />
        </Link>
        <nav
          aria-label="Footer"
          className="flex flex-wrap gap-x-5 gap-y-3 font-medium [&_a:hover]:underline"
        >
          {!PLAY_PAUSED && <Link href="/game">Play</Link>}
          <Link href="/lobby">Multiplayer</Link>
          <Link href="/leaderboard">Leaderboard</Link>
          <Link href="/stats">Stats</Link>
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          {ADS_ENABLED && <Link href="/privacy#ad-choices">Ad choices</Link>}
          <a
            href="https://github.com/YheChen/TorontoGuessr"
            className="inline-flex items-center gap-1"
          >
            GitHub <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        </nav>
        <p className="text-muted-foreground">
          © {new Date().getFullYear()}{" "}
          <a className="hover:underline" href="https://github.com/YheChen">
            Yanzhen Chen
          </a>
        </p>
      </div>
      <p className="container pb-8 text-xs text-muted-foreground">
        An independent project, not affiliated with GeoGuessr AB, Google LLC or
        the City of Toronto.
      </p>
    </footer>
  );
}

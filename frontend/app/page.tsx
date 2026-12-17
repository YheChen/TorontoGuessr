import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronDown, Play } from "lucide-react";
import { StreakBadge } from "@/components/streak-badge";
import { ActivityChart } from "@/components/site/activity-chart";
import { PlayButton } from "@/components/site/play-button";
import { PlayPausedNotice } from "@/components/site/play-paused";
import { resolveApiBaseUrl } from "@/lib/api-base-url";
import { formatDay } from "@/lib/date-toronto";
import { loadHomeStats, type HomeStats } from "@/lib/home-stats";
import { PLAY_PAUSED } from "@/lib/play-status";

// Next needs a literal here. Keep in sync with HOME_STATS_REVALIDATE_SECONDS.
export const revalidate = 300;

const destinations = [
  {
    title: "Daily challenge",
    copy: "The same five spots for everyone. One try a day.",
    href: "/game?mode=daily",
    art: "left",
  },
  {
    title: "Play with friends",
    copy: "Create or join a private room and play together.",
    href: "/lobby",
    art: "center",
  },
  {
    title: "Leaderboard",
    copy: "See how your score stacks up across the city.",
    href: "/leaderboard",
    art: "right",
  },
];

const steps = [
  [
    "Look around",
    "Pan and zoom in Street View. Look for shop signs, streetcar stops and familiar buildings.",
  ],
  [
    "Drop a pin",
    "Mark your guess on the map. Move it as often as you like before the 60 seconds run out.",
  ],
  [
    "See how close you got",
    "Land within 100 metres for 5,000 points. A perfect game is 25,000 across five rounds.",
  ],
];

const updatedAt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export default async function Home() {
  const stats = await loadHomeStats();

  return (
    <div className="container">
      {PLAY_PAUSED && <PlayPausedNotice className="mt-8" />}
      <section className="grid items-center gap-y-8 py-10 sm:py-14 md:grid-cols-[45%_55%] lg:py-16">
        <div>
          <h1 className="font-display text-[clamp(2.6rem,13vw,4.75rem)] leading-[1.02] font-bold tracking-[-0.03em] md:text-[clamp(3.25rem,6.15vw,5.25rem)]">
            How well do
            <br />
            you know
            <br />
            <span className="text-primary">Toronto?</span>
          </h1>
          <p className="mt-5 max-w-[26rem] text-pretty leading-relaxed text-muted-foreground md:pr-6 lg:mt-6 lg:text-lg">
            Guess where you are in downtown Toronto using Google Street View.
            Five rounds, 60 seconds each.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 sm:gap-x-8">
            <PlayButton
              size="xl"
              href="/game"
              className="h-13 gap-3 px-6 sm:px-8"
            >
              <Play aria-hidden="true" className="fill-current" />
              Play now
            </PlayButton>
            <a
              href="#how-to-play"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-primary sm:text-base"
            >
              How to play <ChevronDown aria-hidden="true" className="size-4" />
            </a>
          </div>
          {!PLAY_PAUSED && <StreakBadge className="mt-4" />}
        </div>
        <picture>
          <source
            media="(max-width: 767px)"
            srcSet="/queen-streetcar-768.webp"
          />
          <Image
            src="/queen-streetcar.webp"
            width={1536}
            height={1024}
            alt="The red 501 streetcar curving past Queen Street storefronts, with the CN Tower behind it."
            fetchPriority="high"
            loading="eager"
            className="print-art mx-auto h-auto w-full max-w-xl md:max-w-none"
          />
        </picture>
      </section>

      <nav
        aria-label="More ways to play and compare scores"
        className="grid divide-y border-y md:grid-cols-3 md:divide-x md:divide-y-0 md:py-7"
      >
        {destinations.map(({ title, copy, href, art }) => {
          const paused = PLAY_PAUSED && href !== "/leaderboard";
          const content = (
            <>
              <span
                aria-hidden="true"
                className="print-art size-[4.25rem] shrink-0 bg-[url(/game-links.webp)] bg-[length:300%_100%] md:size-14 lg:size-[4.5rem] xl:size-[5.25rem]"
                style={{ backgroundPosition: art }}
              />
              <span className="w-full flex-1">
                <span className="flex items-center justify-between gap-2 text-lg font-bold tracking-tight group-hover:text-primary md:text-base lg:text-lg xl:text-xl">
                  {title}
                  {!paused && (
                    <ArrowRight
                      aria-hidden="true"
                      className="size-[1.1rem] shrink-0 transition-transform group-hover:translate-x-1"
                    />
                  )}
                </span>
                <span className="mt-1 block max-w-[30ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                  {paused ? "Games are currently paused." : copy}
                </span>
              </span>
            </>
          );
          const classes =
            "flex items-center gap-4 py-5 md:flex-col md:items-start md:gap-3 md:px-5 md:py-1 md:first:pl-0 md:last:pr-0 lg:flex-row lg:items-center lg:px-6 xl:gap-5 xl:px-8";
          return paused ? (
            <div key={href} className={classes}>
              {content}
            </div>
          ) : (
            <Link href={href} key={href} className={`group ${classes}`}>
              {content}
            </Link>
          );
        })}
      </nav>

      <section
        id="how-to-play"
        aria-labelledby="how-heading"
        className="grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1fr_1.3fr] lg:gap-16"
      >
        <div>
          <h2
            id="how-heading"
            className="font-display text-4xl font-bold tracking-tight sm:text-5xl"
          >
            How to play
          </h2>
          <ol className="mt-7 space-y-6">
            {steps.map(([title, body], index) => (
              <li key={title} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="font-mono mt-0.5 text-sm font-semibold text-primary"
                >
                  0{index + 1}
                </span>
                <div>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-1 text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href="/about"
            className="mt-6 inline-flex items-center gap-2 text-sm font-semibold hover:text-primary"
          >
            Rules and scoring{" "}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <figure>
          {/* The pre-sized screenshots include the map attribution. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gameplay-1400.webp"
            srcSet="/gameplay-800.webp 800w, /gameplay-1400.webp 1400w, /gameplay-2400.webp 2400w"
            sizes="(min-width: 1024px) 640px, 100vw"
            width={2400}
            height={1331}
            loading="lazy"
            alt="A round at a downtown intersection with a Jarvis Street sign and a guess marked on the map."
            className="h-auto w-full rounded-lg border"
          />
          <figcaption className="mt-3 text-sm text-muted-foreground">
            A clue on the corner. Can you spot the Jarvis Street sign?
          </figcaption>
        </figure>
      </section>

      {stats && <ActivitySection stats={stats} />}
    </div>
  );
}

function ActivitySection({ stats }: { stats: HomeStats }) {
  const firstDay = stats.days[0].date;
  const apiBaseUrl = resolveApiBaseUrl();
  const facts = [
    { label: "Games started", value: stats.gamesStarted },
    { label: "Completed games", value: stats.gamesFinished },
    {
      label: "Starts in the last 30 days",
      value: stats.gamesStartedLast30Days,
    },
  ];

  return (
    <section
      aria-labelledby="activity-heading"
      className="grid gap-10 border-t py-14 sm:py-20 lg:grid-cols-[1fr_1.3fr] lg:gap-16"
    >
      <div>
        <h2
          id="activity-heading"
          className="font-display text-4xl font-bold tracking-tight sm:text-5xl"
        >
          City activity
        </h2>
        <p className="mt-3 text-muted-foreground">
          Games played since {formatDay(firstDay)}, {firstDay.slice(0, 4)}.
        </p>
        <dl className="my-5 divide-y border-y">
          {facts.map(({ label, value }) => (
            <div
              key={label}
              className="flex items-center justify-between gap-3 py-3"
            >
              <dt className="text-sm">{label}</dt>
              <dd className="text-lg font-semibold tabular">
                {value.toLocaleString("en-CA")}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          href="/stats"
          className="inline-flex items-center gap-2 text-sm font-semibold hover:text-primary"
        >
          Explore game stats{" "}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <figure className="min-w-0">
        <ActivityChart days={stats.days} busiestDay={stats.busiestDay} />
        <figcaption className="mt-4 text-sm leading-relaxed text-muted-foreground">
          Each bar shows games started that day. The solid section shows games
          finished. Updated {updatedAt.format(new Date(stats.generatedAt))}
          {apiBaseUrl && (
            <>
              {" "}
              via the{" "}
              <a
                href={`${apiBaseUrl}/stats/games`}
                className="underline underline-offset-2"
              >
                stats API
              </a>
            </>
          )}
          .
        </figcaption>
      </figure>
    </section>
  );
}

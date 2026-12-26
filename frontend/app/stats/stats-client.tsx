"use client";

import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { Line, LineChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { PlayButton } from "@/components/site/play-button";
import { ScoreRange } from "@/components/score-range";
import { AdSlot } from "@/components/site/ad-slot";
import { LoadingScreen, ErrorCard, EmptyState } from "@/components/site/states";
import { fetchGameStats } from "@/lib/api";
import { daysSinceLaunch, formatDay } from "@/lib/date-toronto";
import type { GameStatsResponse } from "@/lib/types";

type RangeKey = "day" | "week" | "month" | "all";

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string }> = [
  { value: "day", label: "Today" },
  { value: "week", label: "7 days" },
  { value: "month", label: "30 days" },
  { value: "all", label: "All time" },
];

function rangeToDays(range: RangeKey): number {
  switch (range) {
    case "day":
      return 1;
    case "week":
      return 7;
    case "month":
      return 30;
    case "all":
      return daysSinceLaunch();
  }
}

const chartConfig = {
  gamesStarted: {
    label: "Games started",
    color: "hsl(var(--foreground))",
  },
  gamesFinished: {
    label: "Games finished",
    color: "hsl(var(--primary))",
  },
} satisfies ChartConfig;

export function StatsClient() {
  const [range, setRange] = useState<RangeKey>("month");
  const [stats, setStats] = useState<GameStatsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isCancelled = false;

    const load = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await fetchGameStats(rangeToDays(range));
        if (!isCancelled) {
          setStats(response);
        }
      } catch {
        if (!isCancelled) {
          setErrorMessage(
            "Game activity is unavailable right now. Please try again.",
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      isCancelled = true;
    };
  }, [range, reloadKey]);

  const totals = stats?.totals ?? { gamesStarted: 0, gamesFinished: 0 };
  // A game can finish after midnight, outside the day it was started.
  const completionRate = totals.gamesStarted
    ? `${Math.round((totals.gamesFinished / totals.gamesStarted) * 100)}%`
    : "—";

  const busiestDay = (stats?.series ?? []).reduce<{
    date: string;
    gamesStarted: number;
  } | null>(
    (best, entry) =>
      entry.gamesStarted > (best?.gamesStarted ?? 0) ? entry : best,
    null,
  );

  const singleDay = stats?.series.length === 1;
  const metrics = [
    {
      label: "Games started",
      value: totals.gamesStarted.toLocaleString("en-CA"),
    },
    {
      label: "Games finished",
      value: totals.gamesFinished.toLocaleString("en-CA"),
    },
    { label: "Finishes / starts", value: completionRate },
    {
      label: "Busiest day",
      value: busiestDay ? formatDay(busiestDay.date) : "—",
    },
  ];

  return (
    <section className="container max-w-5xl py-10 sm:py-14">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            Game stats
          </h1>
          <p className="mt-3 text-muted-foreground">
            Games started and finished each day, in Toronto time.
          </p>
        </div>
        <ScoreRange options={RANGE_OPTIONS} value={range} onChange={setRange} />
      </div>

      <div className="mt-8">
        {isLoading && <LoadingScreen title="Loading game stats…" />}
        {!isLoading && errorMessage && (
          <ErrorCard
            title="Couldn’t load game stats"
            message={errorMessage}
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        )}
        {!isLoading &&
          !errorMessage &&
          stats &&
          (totals.gamesStarted === 0 && totals.gamesFinished === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No games in this range yet"
              description="Choose a longer period or start a game."
              action={
                <PlayButton href="/game" className="mt-1">
                  Play now
                </PlayButton>
              }
            />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-y-5 border-y py-6 sm:grid-cols-4">
                {metrics.map(({ label, value }) => (
                  <div
                    key={label}
                    className="even:border-l even:pl-4 sm:border-l sm:pl-6 sm:first:border-0 sm:first:pl-0 sm:even:pl-6"
                  >
                    <dt className="text-xs font-medium text-muted-foreground sm:text-sm">
                      {label}
                    </dt>
                    <dd className="mt-1 text-2xl font-semibold tracking-tight tabular lg:text-3xl">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">
                    {singleDay ? "Today’s activity" : "Daily activity"}
                  </h2>
                  <p
                    role="status"
                    className="mt-1 text-sm text-muted-foreground"
                  >
                    {stats.rangeStart &&
                      stats.rangeEnd &&
                      (singleDay
                        ? formatDay(stats.rangeStart)
                        : `${formatDay(stats.rangeStart)} to ${formatDay(stats.rangeEnd)}`)}
                  </p>
                </div>
                {!singleDay && (
                  <div className="flex gap-5 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-5 border-t-2 border-foreground" />
                      Started
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-5 border-t-2 border-dashed border-primary" />
                      Finished
                    </span>
                  </div>
                )}
              </div>
              {singleDay ? (
                <dl className="mt-6 space-y-4">
                  {(["gamesStarted", "gamesFinished"] as const).map((key) => (
                    <div key={key}>
                      <dt className="text-sm font-medium">
                        {chartConfig[key].label}
                      </dt>
                      <dd className="mt-1.5 flex items-center gap-4 text-sm font-semibold tabular">
                        <div
                          className="h-3 flex-1 overflow-hidden rounded-sm bg-muted"
                          aria-hidden="true"
                        >
                          <div
                            style={{
                              width: `${(totals[key] / Math.max(totals.gamesStarted, totals.gamesFinished)) * 100}%`,
                              backgroundColor: chartConfig[key].color,
                            }}
                            className="h-full"
                          />
                        </div>
                        <span className="w-16 text-right">
                          {totals[key].toLocaleString("en-CA")}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <>
                  <ChartContainer
                    config={chartConfig}
                    className="mt-6 aspect-auto h-60 w-full focus-within:ring-2 focus-within:ring-ring sm:h-80"
                  >
                    <LineChart
                      data={stats.series}
                      accessibilityLayer
                      title="Games started and finished per day"
                      margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid
                        vertical={false}
                        stroke="hsl(var(--border))"
                      />
                      <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        minTickGap={24}
                        tickFormatter={formatDay}
                      />
                      <YAxis
                        width={36}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            labelFormatter={(value) => formatDay(String(value))}
                          />
                        }
                      />
                      <Line
                        dataKey="gamesStarted"
                        stroke="var(--color-gamesStarted)"
                        strokeWidth={2}
                        dot={stats.series.length <= 7}
                        isAnimationActive={false}
                      />
                      <Line
                        dataKey="gamesFinished"
                        stroke="var(--color-gamesFinished)"
                        strokeWidth={2}
                        strokeDasharray="6 3"
                        dot={stats.series.length <= 7}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ChartContainer>
                  <details className="mt-6 border-t pt-4 text-sm">
                    <summary className="w-fit cursor-pointer font-medium">
                      View daily counts
                    </summary>
                    <div className="mt-3 max-h-72 overflow-auto" tabIndex={0}>
                      <table className="w-full text-right tabular">
                        <caption className="sr-only">Games per day</caption>
                        <thead className="sticky top-0 bg-background text-muted-foreground">
                          <tr>
                            <th
                              scope="col"
                              className="py-2 text-left font-medium"
                            >
                              Date
                            </th>
                            <th scope="col" className="font-medium">
                              Started
                            </th>
                            <th scope="col" className="font-medium">
                              Finished
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {stats.series.map(
                            ({ date, gamesStarted, gamesFinished }) => (
                              <tr key={date}>
                                <th
                                  scope="row"
                                  className="py-2 text-left font-normal"
                                >
                                  <time dateTime={date}>
                                    {formatDay(date)}, {date.slice(0, 4)}
                                  </time>
                                </th>
                                <td>{gamesStarted.toLocaleString("en-CA")}</td>
                                <td>{gamesFinished.toLocaleString("en-CA")}</td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </>
              )}
            </>
          ))}
      </div>
      <AdSlot slot="content" className="mt-12" />
    </section>
  );
}

import { expect, test, type Page } from "@playwright/test";

/**
 * The bug class nothing else in this repo can catch.
 *
 * Every assertion here is either a measured geometry or a real cross-origin
 * request. jsdom gives neither: it computes no layout, getBoundingClientRect
 * returns zeros, no stylesheet applies, and it does not preflight.
 *
 * FOOTPRINT. Reaching the results stage means starting a real game against the
 * real backend, so each run leaves one game_sessions row. It deliberately stops
 * after ONE round of five, so the session stays in_progress, never finishes, and
 * therefore never reaches the leaderboard or the daily stats. An abandoned
 * in-progress row is already the overwhelmingly common shape in that table.
 *
 * WHERE IT CAN RUN. Only against a deployment on an origin the Google Maps key
 * allows, which today means the production domain. A localhost build renders the
 * map containers but Maps refuses the referrer, so no pin can be placed; the
 * suite asserts the absence of that error rather than sailing past it, which is
 * why a local run fails loudly instead of silently proving nothing.
 */

/** Google's own text when it refuses the referrer or the key. */
const MAPS_FAILURE = /didn't load Google Maps correctly|for development purposes only/i;

/** The nav is sticky, so its bottom edge is the offset every page sits below. */
async function navBottom(page: Page): Promise<number> {
  const box = await page.locator("header, nav").first().boundingBox();
  return box ? box.y + box.height : 0;
}

/**
 * Whether this deployment has play switched off (lib/play-status.ts).
 *
 * While it is, /game and /lobby show the paused notice instead of a game, so
 * the gameplay tests have nothing to play. They skip with that reason, the way
 * the sign-in test skips when accounts are not configured: pausing is a
 * deployment choice, not a regression. Every layout check still runs.
 */
async function playIsPaused(page: Page): Promise<boolean> {
  return (await page.getByTestId("play-paused").count()) > 0;
}

async function skipIfPlayPaused(page: Page): Promise<void> {
  test.skip(
    await playIsPaused(page),
    "Play is paused on this deployment (lib/play-status.ts), so there is no game to play."
  );
}

/**
 * Skip when there is no game to play on /game: paused, or today's games are
 * used up (the backend's daily game limit, backend/src/play-limit.ts).
 *
 * The limit is only known once /games/start answers, so this waits for either
 * the game or the limit screen. Skipped rather than failed for the same reason
 * as the pause: running out of games is the limit doing its job, not a
 * regression. Each run of this suite uses one of the day's games.
 */
async function skipIfPlayUnavailable(page: Page): Promise<void> {
  await skipIfPlayPaused(page);

  const limit = page.getByTestId("play-limit");
  await expect(page.getByTestId("game-panorama").or(limit)).toBeVisible({
    timeout: 30_000,
  });
  test.skip(
    await limit.isVisible(),
    "Today's games are used up on this deployment (the daily game limit), so there is no game to play."
  );
}

/**
 * Horizontal overflow of the document, in pixels, measured once the page has
 * stopped changing size.
 *
 * The settle is not belt-and-braces. Measuring immediately after goto() caught
 * pages mid-webfont-swap on CI's Linux Chromium, where the fallback face is wider
 * than the loaded one, and reported 3-4px of overflow that was gone a frame
 * later. It showed up as a DIFFERENT set of failing page-and-width pairs on every
 * retry, which is the signature of a race rather than a layout constant, and it
 * did not reproduce on macOS where the font resolves faster.
 *
 * document.fonts.ready is the specific fix; the two animation frames after it let
 * the reflow that font swap causes actually land.
 */
async function pageOverflow(page: Page): Promise<number> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    return (
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
    );
  });
}

/**
 * How much sideways overflow is tolerated.
 *
 * 1px, which is a sub-pixel rounding guard and nothing more: every page measures
 * exactly 0 at all nineteen widths swept below. It was briefly 8px to accommodate
 * a real 4px escape from a decorative glow behind the hero; that is fixed, so the
 * bar is back where it belongs.
 */
const OVERFLOW_TOLERANCE_PX = 1;

/**
 * Widths swept by the responsive check.
 *
 * The three boundary values are the point. A single 877px min-content width in
 * the hero used to blow the whole layout out between 640px and 1023px, worst at
 * 640px with 281px of sideways scroll, while 390px and 1280px both measured a
 * tidy 4px and looked fine. Testing two comfortable widths proved nothing about
 * the band in between, which includes 768px, the commonest tablet width there is.
 * 767/768/769 bracket the md breakpoint, where the desktop nav appears and where
 * the navbar used to spill its Play button past the viewport edge.
 */
const SWEEP_WIDTHS = [
  320, 360, 390, 414, 540, 640, 700, 767, 768, 769, 834, 900, 1023, 1024, 1280,
  1440, 1920,
] as const;

/** Pages that render fully without Google Maps, so a sweep can be cheap. */
const SWEEP_PATHS = [
  "/",
  "/leaderboard",
  "/about",
  "/stats",
  "/lobby",
  "/privacy",
  "/terms",
] as const;

test("the landing page renders its hero", async ({ page }) => {
  await page.goto("/");
  if (await playIsPaused(page)) {
    // The way in is still there, switched off, with the reason beside it.
    await expect(page.getByTestId("play-paused")).toBeVisible();
    await expect(page.getByRole("button", { name: /play now/i }).first()).toBeDisabled();
  } else {
    await expect(page.getByRole("link", { name: /play/i }).first()).toBeVisible();
  }
  expect(await pageOverflow(page), "horizontal page overflow").toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
});

test("the sign-in dialog opens", async ({ page }) => {
  await page.goto("/");

  const signIn = page.getByRole("button", { name: /sign in/i }).first();
  // Skipped rather than failed when accounts are not configured for the target:
  // isAuthConfigured renders no control at all, and that is a deployment choice,
  // not a regression.
  if ((await signIn.count()) === 0) {
    test.skip(true, "Accounts are not configured on this deployment.");
  }

  await signIn.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/email/i)).toBeVisible();
});

test("the leaderboard renders rows or says it is empty", async ({ page }) => {
  await page.goto("/leaderboard");
  // Either real rows or a stated empty state. A blank panel is the failure.
  const rows = page.getByTestId("leaderboard-row");
  const empty = page.getByText(/no scores yet/i);
  await expect(rows.first().or(empty.first())).toBeVisible();
  expect(await pageOverflow(page), "horizontal page overflow").toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
});

/**
 * No page may scroll sideways, at any width.
 *
 * The cheapest test here and the one that would have caught the most: a hero
 * column stuck at 877px across the whole tablet band, and a navbar spilling its
 * Play button past the viewport edge at exactly 768px. Neither was visible at the
 * two widths the rest of this file happens to use.
 */
test("no page scrolls sideways at any width", async ({ page }) => {
  const failures: string[] = [];

  for (const path of SWEEP_PATHS) {
    for (const width of SWEEP_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const overflow = await pageOverflow(page);
      if (overflow > OVERFLOW_TOLERANCE_PX) {
        failures.push(`${path} at ${width}px overflows by ${overflow}px`);
      }
    }
  }

  expect(failures, failures.join("; ")).toEqual([]);
});

/**
 * The navbar has to fit inside its own container.
 *
 * Separate from the overflow sweep because it fails EARLIER and says more. When
 * the three navbar groups need more than the content box, justify-between runs
 * out of free space and the last one spills right; at 768px that clipped the Play
 * button's rounded corner flat against the viewport edge while the document
 * itself only reported 1px, which is easy to dismiss as rounding.
 */
test("the navbar fits inside its container at every width", async ({ page }) => {
  const failures: string[] = [];
  await page.goto("/");

  for (const width of SWEEP_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const spill = await page.evaluate(async () => {
      // Same font settle as pageOverflow: this measures rendered text too.
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      const inner = document.querySelector("header > div");
      if (!(inner instanceof HTMLElement)) return 0;
      const last = inner.lastElementChild;
      if (!(last instanceof HTMLElement)) return 0;
      const paddingRight = parseFloat(getComputedStyle(inner).paddingRight);
      const contentRight = inner.getBoundingClientRect().right - paddingRight;
      return last.getBoundingClientRect().right - contentRight;
    });
    if (spill > 1) {
      failures.push(`the navbar spills ${Math.round(spill)}px at ${width}px`);
    }
  }

  expect(failures, failures.join("; ")).toEqual([]);
});

test.describe("a round of play", () => {
  test("mounts both maps, scores a guess, and keeps the results flush", async ({
    page,
  }) => {
    const failures: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/games/") && !response.ok()) {
        failures.push(
          `${response.status()} ${response.request().method()} ${response.url()}`
        );
      }
    });

    await page.goto("/game");
    await skipIfPlayUnavailable(page);

    const panorama = page.getByTestId("game-panorama");
    const map = page.getByTestId("game-map");
    await expect(panorama).toBeVisible();
    await expect(map).toBeVisible();

    // A broken or referrer-refused Maps key takes the entire game down while the
    // API keeps answering 200, so the existing curl smoke test would not notice.
    // Checked before anything else, because every assertion after it depends on
    // Maps working and would otherwise fail for a misleading reason.
    //
    // The wait is not padding. Google paints its own error banner a beat after
    // the container mounts, and toHaveCount(0) passes the instant the text is
    // absent, so without it this raced: some runs sailed past a map that was
    // already dead and then failed several steps later with an unrelated-looking
    // message. Confirmed by reading the console, which says
    // RefererNotAllowedMapError.
    await page.waitForTimeout(2_000);
    await expect(
      page.getByText(MAPS_FAILURE),
      "Google Maps refused to load"
    ).toHaveCount(0);

    // Both surfaces are real, sized boxes, not collapsed containers that exist.
    for (const [name, locator] of [
      ["panorama", panorama],
      ["map", map],
    ] as const) {
      const box = await locator.boundingBox();
      expect(box, `${name} has no box`).not.toBeNull();
      expect(box!.width, `${name} width`).toBeGreaterThan(200);
      expect(box!.height, `${name} height`).toBeGreaterThan(200);
    }

    // Google's copyright, terms and "Report a problem" run along the bottom
    // 14px of Street View and have to stay readable, so the guess panel that
    // floats over the viewer has to stop above them.
    const viewer = (await panorama.boundingBox())!;
    const panel = (await page.getByTestId("submit-guess").boundingBox())!;
    expect(
      viewer.y + viewer.height - (panel.y + panel.height),
      "the guess panel crowds Google's attribution",
    ).toBeGreaterThanOrEqual(20);

    // Place a pin.
    //
    // The target MOVES between attempts, and that is the whole trick. Clicking a
    // Google Maps place label fires a POI click that the map's own onClick never
    // sees, so retrying the same coordinate retries the same failure forever. The
    // centre of a Toronto-framed map is exactly where the "Toronto" label sits.
    // These offsets also stay clear of the zoom controls (bottom right) and the
    // attribution strip (bottom edge).
    const targets = [
      [0.3, 0.32],
      [0.68, 0.3],
      [0.5, 0.5],
      [0.25, 0.62],
      [0.42, 0.22],
    ] as const;
    const submit = page.getByTestId("submit-guess");
    let attempt = 0;
    await expect(async () => {
      const box = await map.boundingBox();
      const [fx, fy] = targets[attempt % targets.length]!;
      attempt += 1;
      await page.mouse.click(box!.x + box!.width * fx, box!.y + box!.height * fy);
      await expect(submit).toBeEnabled({ timeout: 2_000 });
    }).toPass({ timeout: 40_000 });

    await submit.click();

    // The result arriving at all is the assertion that matters most here: the
    // guess carries the X-Play-Token header, so a real browser preflight had to
    // accept it. curl does not preflight, so nothing else checks that.
    const result = page.getByTestId("round-result");
    // The request check comes FIRST. When the guess call fails, the result card
    // simply never appears, and asserting on the card first reports "element not
    // visible" while the status code that explains it sits unread in `failures`.
    await expect(async () => {
      expect(failures, "gameplay requests failed").toEqual([]);
      await expect(result).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 25_000 });

    // ── The PR 39 regression ──────────────────────────────────────────────
    // A 256px prefetch surface dropped into normal flow and pushed the results
    // down. Measured as the gap between the top of the stage and the top of the
    // result card, which is a few px normally and was 272px during the bug.
    // The prefetch surface is gone; the panorama kept mounted behind the
    // results is the node that could do the same thing now.
    const stageBox = await page.getByTestId("game-stage").boundingBox();
    const resultBox = await result.boundingBox();
    expect(stageBox).not.toBeNull();
    expect(resultBox).not.toBeNull();

    const gap = resultBox!.y - stageBox!.y;
    expect(
      gap,
      `${Math.round(gap)}px between the stage and the result card; the PR 39 bug measured 272px`
    ).toBeLessThan(64);

    // And the stage itself still starts just under the nav.
    const stageOffset = stageBox!.y - (await navBottom(page));
    expect(stageOffset, "gap between the nav and the stage").toBeLessThan(64);

    // The panorama now stays mounted behind the results, already loading the
    // next round, because Google bills every panorama the page builds and this
    // keeps a game at one. That makes it the node that must stay out of sight
    // (and, per the gap check above, out of the flow) while results show.
    await expect(
      panorama,
      "the kept panorama is showing over the results"
    ).toBeHidden();

    expect(
      await pageOverflow(page),
      "horizontal page overflow on the results stage"
    ).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);

    // And it comes back for round two as a real, sized surface. The reused
    // viewer is resized on its way back; one that missed that would return
    // collapsed or at its hidden size. Round two is still in progress, so the
    // footprint described at the top is unchanged.
    await page.getByRole("button", { name: /next round/i }).click();
    await expect(panorama).toBeVisible();
    const returned = await panorama.boundingBox();
    expect(returned, "panorama has no box in round two").not.toBeNull();
    expect(returned!.width, "panorama width in round two").toBeGreaterThan(200);
    expect(returned!.height, "panorama height in round two").toBeGreaterThan(
      200
    );
  });

  test("the stage fits a phone viewport without sideways scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/game");
    await skipIfPlayUnavailable(page);
    await expect(page.getByTestId("game-panorama")).toBeVisible();

    expect(
      await pageOverflow(page),
      "horizontal page overflow at 390px"
    ).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
  });
});

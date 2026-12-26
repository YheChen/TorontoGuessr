import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

/**
 * DELETE /me.
 *
 * The route exists because App Store Review Guideline 5.1.1(v) requires in-app
 * account deletion from any app that can create an account, so these tests are
 * the shipping gate for the mobile client rather than a nicety.
 *
 * The one that matters most is "destroys the identity". Steps 1 and 2 are
 * visible to anyone reading the response; step 3 is not, and its absence turns
 * the whole route into an account reset that still answers 200 { deleted: true }
 * and still fails review.
 */

const SUPABASE_URL = "https://project-under-test.supabase.co";
const HS_SECRET = "test-only-symmetric-secret-long-enough-for-hs256";
const USER_ID = "3f2b1c44-5d6e-47a8-9b0c-1d2e3f4a5b6c";

// Set before the modules are imported: supabase.ts reads SUPABASE_URL once, at
// module scope, and loadEnv() never overwrites a key that is already present, so
// these win over whatever the developer's .env holds.
process.env.SUPABASE_URL = SUPABASE_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-role-key";
process.env.SUPABASE_JWT_SECRET = HS_SECRET;

const { routeRequest } = await import("../src/router.js");
const { resetProfileStoreState } = await import("../src/profile-store.js");
const { resetRateLimits } = await import("../src/rate-limit.js");
const { resolveDefaultUsername } = await import("../src/username-utils.js");

interface RecordedCall {
  method: string;
  url: string;
  body: unknown;
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * What each round trip answers. Overridden per test.
 *
 * readProfile/insertProfile are only reached by the GET /me case below, which
 * covers the state deletion leaves behind: a token that still verifies for an
 * identity that is gone.
 */
const replies = {
  detachGames: () => jsonResponse(200, [{ id: "game-1" }]),
  deleteProfile: () => jsonResponse(200, [{ user_id: USER_ID }]),
  deleteIdentity: () => jsonResponse(200, {}),
  readProfile: () => jsonResponse(200, []),
  insertProfile: () => jsonResponse(201, [profileRow()]),
};

function profileRow(): Record<string, unknown> {
  return {
    user_id: USER_ID,
    display_name: null,
    is_anonymous: false,
    current_streak: 0,
    best_streak: 0,
    last_played_date: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

let calls: RecordedCall[] = [];
const realFetch = globalThis.fetch;

function findCall(fragment: string): RecordedCall | undefined {
  return calls.find((call) => call.url.includes(fragment));
}

beforeEach(() => {
  calls = [];
  resetRateLimits();
  resetProfileStoreState();
  replies.detachGames = () => jsonResponse(200, [{ id: "game-1" }]);
  replies.deleteProfile = () => jsonResponse(200, [{ user_id: USER_ID }]);
  replies.deleteIdentity = () => jsonResponse(200, {});
  replies.readProfile = () => jsonResponse(200, []);
  replies.insertProfile = () => jsonResponse(201, [profileRow()]);

  globalThis.fetch = vi.fn(
    async (input: unknown, init?: { method?: string; body?: unknown }) => {
      const url = String(input);
      calls.push({
        method: init?.method ?? "GET",
        url,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });

      if (url.includes("/rest/v1/game_sessions")) {
        return replies.detachGames();
      }
      if (url.includes("/rest/v1/profiles")) {
        const method = init?.method ?? "GET";
        if (method === "DELETE") {
          return replies.deleteProfile();
        }
        return method === "GET" ? replies.readProfile() : replies.insertProfile();
      }
      if (url.includes("/auth/v1/admin/users/")) {
        return replies.deleteIdentity();
      }
      throw new Error(`Unexpected request in test: ${init?.method} ${url}`);
    }
  ) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetRateLimits();
  resetProfileStoreState();
});

async function mintToken(sub: string = USER_ID): Promise<string> {
  return new SignJWT({ is_anonymous: false, role: "authenticated" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(HS_SECRET));
}

interface Captured {
  status: number;
  body: Record<string, unknown>;
}

async function callMe(method: string, token?: string): Promise<Captured> {
  const request = {
    method,
    url: "/me",
    headers: {
      host: "backend.test",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  } as unknown as IncomingMessage;

  const captured: Captured = { status: 0, body: {} };
  const response = {
    statusCode: 0,
    setHeader: () => response,
    writeHead: (status: number) => {
      captured.status = status;
      return response;
    },
    end: (chunk?: string) => {
      captured.body = chunk ? JSON.parse(chunk) : {};
      return response;
    },
    on: () => response,
  };

  await routeRequest(request, response as unknown as ServerResponse);
  return captured;
}

async function deleteMe(token?: string): Promise<Captured> {
  return callMe("DELETE", token);
}

async function getMe(token?: string): Promise<Captured> {
  return callMe("GET", token);
}

describe("DELETE /me", () => {
  it("deletes the profile, releases the games, then destroys the identity", async () => {
    const result = await deleteMe(await mintToken());

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ deleted: true });

    // The order is the design, so it is asserted rather than assumed. The
    // profile delete goes FIRST because it is the step that can refuse the whole
    // operation with a 503, and the game detach is the step that cannot be
    // undone; doing them the other way round meant an unavailable deletion had
    // already unattributed every game the player had ever finished. The identity
    // goes last, because that is the step that makes this a deletion at all.
    expect(calls.map((call) => `${call.method} ${new URL(call.url).pathname}`)).toEqual([
      "DELETE /rest/v1/profiles",
      "PATCH /rest/v1/game_sessions",
      `DELETE /auth/v1/admin/users/${USER_ID}`,
    ]);
  });

  it("unattributes the games instead of deleting them", async () => {
    // A leaderboard row records a game that was really played. Deleting the rows
    // would rewrite the public board and the stats history, which is not what a
    // player asking to delete their account asked for; nulling user_id lands
    // them in the "Guest NNNN" shape the app already publishes.
    await deleteMe(await mintToken());

    const detach = findCall("/rest/v1/game_sessions");
    expect(detach?.method).toBe("PATCH");
    expect(detach?.body).toEqual({
      user_id: null,
      username: "Guest",
      // The per-day hashes that could still group the games into one player's.
      ip_key: null,
      client_key: null,
      daily_key: null,
    });
    expect(detach?.url).toContain(`user_id=eq.${USER_ID}`);
    expect(calls.some((call) => call.method === "DELETE" && call.url.includes("game_sessions"))).toBe(false);
  });

  it("releases the typed handle, not just the account link", async () => {
    // game_sessions.username is free text the player entered on the summary
    // screen, and it is often a real first name. Nulling only user_id would make
    // the deletion counterproductive: the leaderboard prefers the account's
    // display_name while the account exists, so removing the profile would
    // UNCOVER that older typed handle on every game they ever finished.
    //
    // "Guest" rather than null because the column is `not null`, and it is the
    // one value resolveDefaultUsername maps to the deterministic "Guest NNNN"
    // the board already renders for guests.
    await deleteMe(await mintToken());

    const detach = findCall("/rest/v1/game_sessions");
    const body = detach?.body as Record<string, unknown>;
    expect(body.username).toBe("Guest");
    expect(resolveDefaultUsername(String(body.username), "session-1")).toMatch(
      /^Guest \d{4}$/
    );
  });

  it("destroys the identity, without which deletion is only a reset", async () => {
    // The step whose absence is invisible from the response. Tokens are verified
    // by signature, not by looking the user up, so a client whose access token
    // outlives this call would pass auth on its next GET /me and have a blank
    // profile lazily re-created for it.
    await deleteMe(await mintToken());

    const identity = findCall("/auth/v1/admin/users/");
    expect(identity).toBeDefined();
    expect(identity?.method).toBe("DELETE");
    expect(identity?.url).toBe(
      `${SUPABASE_URL}/auth/v1/admin/users/${USER_ID}`
    );
  });

  it("never reports success when the identity survives", async () => {
    // The other half of the same guarantee: a failed identity deletion has to
    // surface, because 200 { deleted: true } over a live account is the exact
    // outcome 5.1.1(v) forbids.
    replies.deleteIdentity = () =>
      jsonResponse(500, { msg: "Database error deleting user" });

    const result = await deleteMe(await mintToken());

    expect(result.status).toBe(500);
    expect(result.body.deleted).toBeUndefined();
    expect(String(result.body.error)).toMatch(/deleting user/i);
  });

  it("answers 200 for an account that is already gone", async () => {
    // Idempotence is a requirement, not a nicety. A client that loses the first
    // response to a dropped connection retries, and must not be stranded on an
    // error for an account that no longer exists.
    replies.detachGames = () => jsonResponse(200, []);
    replies.deleteProfile = () => jsonResponse(200, []);
    replies.deleteIdentity = () =>
      jsonResponse(404, { msg: "User not found", error_code: "user_not_found" });

    const result = await deleteMe(await mintToken());

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ deleted: true });
  });

  it("requires a signed-in user", async () => {
    const result = await deleteMe();

    expect(result.status).toBe(401);
    expect(result.body).toEqual({ error: "Sign in to use this." });
    // Nothing was touched, so an unauthenticated caller costs no round trips.
    expect(calls).toEqual([]);
  });

  it("caps repeated deletion attempts", async () => {
    const token = await mintToken();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await deleteMe(token)).status).toBe(200);
    }

    const capped = await deleteMe(token);
    expect(capped.status).toBe(429);
    expect(capped.body).toEqual({
      error: "Too many updates. Please wait a moment.",
    });
  });

  it("reports 503 when the profiles table is missing", async () => {
    replies.deleteProfile = () =>
      jsonResponse(404, {
        message: 'relation "public.profiles" does not exist',
      });

    const result = await deleteMe(await mintToken());

    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      error: "Accounts are not available yet. Please try again later.",
    });
    // And NOTHING was destroyed on the way to saying so. A response telling the
    // client the deletion could not be performed must not have already stripped
    // the attribution from every game the account played: that is irreversible,
    // nothing records which rows were nulled, and the player is invited to retry
    // as if the failure had cost them nothing.
    expect(findCall("/rest/v1/game_sessions")).toBeUndefined();
    // The identity is still standing too. Destroying it after the profile
    // delete failed would leave a signed-in player with an unusable token and
    // no way to try again.
    expect(findCall("/auth/v1/admin/users/")).toBeUndefined();
  });

  it("costs nothing at all once the profiles table is known to be missing", async () => {
    // markTableMissing() latches for the life of the warm instance, so every
    // later request short-circuits before the first round trip. That has to
    // include the detach, or one missing migration turns DELETE /me into a
    // history-wiping no-op for every caller the instance serves.
    replies.deleteProfile = () =>
      jsonResponse(404, {
        message: 'relation "public.profiles" does not exist',
      });
    expect((await deleteMe(await mintToken())).status).toBe(503);

    calls = [];
    replies.deleteProfile = () => jsonResponse(200, [{ user_id: USER_ID }]);

    const second = await deleteMe(await mintToken());

    expect(second.status).toBe(503);
    expect(calls).toEqual([]);
  });

  it("still deletes the account when games were never attributable", async () => {
    // link_game_sessions_to_accounts.sql is a separate migration. On a database
    // without it there is nothing to detach, and that must not block deletion.
    replies.detachGames = () =>
      jsonResponse(400, { message: 'column "user_id" does not exist' });

    const result = await deleteMe(await mintToken());

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ deleted: true });
    expect(findCall("/rest/v1/profiles")).toBeDefined();
    expect(findCall("/auth/v1/admin/users/")).toBeDefined();
  });

  it("still releases the name when the hash columns are not migrated", async () => {
    // PostgREST refuses the whole PATCH over one unknown column. Treating that
    // as "not attributable" would leave the typed name on every game.
    let attempts = 0;
    replies.detachGames = () => {
      attempts += 1;
      const missing = ["ip_key", "client_key"][attempts - 1];
      return missing
        ? jsonResponse(400, {
            message: `Could not find the '${missing}' column of 'game_sessions' in the schema cache`,
          })
        : jsonResponse(200, [{ id: "game-1" }]);
    };

    expect((await deleteMe(await mintToken())).status).toBe(200);

    const patches = calls.filter((call) => call.url.includes("game_sessions"));
    expect(patches.at(-1)?.body).toEqual({
      user_id: null,
      username: "Guest",
      daily_key: null,
    });
  });

  it("caps attempts per account rather than per address", async () => {
    // The bucket is keyed on the verified user id, so an unauthenticated caller
    // cannot spend it. An IP bucket on this route would let five anonymous calls
    // lock out everyone behind one NAT — on the single route App Store Review
    // Guideline 5.1.1(v) requires to be reachable — while an actual abuser just
    // rotates X-Forwarded-For.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      expect((await deleteMe()).status).toBe(401);
    }

    expect((await deleteMe(await mintToken())).status).toBe(200);
  });
});

describe("GET /me after the account is deleted", () => {
  it("answers 401 rather than leaking a foreign key violation as a 500", async () => {
    // Tokens are verified by signature and never looked up, so the client's
    // access token keeps passing auth for up to an hour after the identity is
    // destroyed. getOrCreateProfile then tries to insert, and profiles.user_id
    // references auth.users, so Postgres refuses it.
    //
    // The refusal is correct — it is what stops a deleted account being
    // resurrected as a blank profile — but it is an authentication failure, not
    // a server fault. A 500 leaves a second signed-in device retrying a
    // "backend outage" forever instead of signing out, and echoes the table and
    // constraint names to whoever asked.
    replies.insertProfile = () =>
      jsonResponse(409, {
        code: "23503",
        message:
          'insert or update on table "profiles" violates foreign key constraint "profiles_user_id_fkey"',
      });

    const result = await getMe(await mintToken());

    expect(result.status).toBe(401);
    expect(result.body).toEqual({
      error: "This account no longer exists. Sign in again.",
    });
    expect(String(result.body.error)).not.toMatch(/constraint|profiles_user_id/i);
  });
});

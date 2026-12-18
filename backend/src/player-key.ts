import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import type { IncomingMessage } from "node:http";
import { readClientId } from "./daily-attempt.js";
import { torontoDateKey } from "./date-toronto.js";
import { clientIp } from "./rate-limit.js";

/**
 * Who started a game, as far as the leaderboard hold rule needs to know, and no
 * further.
 *
 * WHY. Answers to a round leak through Google's Street View widget, so a
 * determined player can post a perfect game whenever they like. One person
 * doing that dozens of times a day, under a new name each time, is what filled
 * the boards in October 2026. Recognising "the same player again" needs some
 * notion of a player for guests too, who have no account.
 *
 * WHAT IS STORED. Two keyed hashes per game: one of the IP address the game was
 * started from, one of the browser's random id (the `x-client-id` header, see
 * daily-attempt.ts). Never the address or the id themselves.
 *
 * WHY KEYED, AND WHY PER DAY. An IPv4 address is one of about four billion, so a
 * plain hash of one can be reversed by trying them all; a hash keyed with a
 * server secret cannot. The Toronto date goes into every key, so the same
 * player gets different keys each day: the columns can group one day's games and
 * cannot follow anybody from one day to the next, the same stance the daily
 * challenge's attempt key takes.
 *
 * The secret is PLAYER_KEY_SECRET when set. Otherwise it is derived from the
 * Supabase service role key, which the backend cannot run without, under a fixed
 * label so the two keys are never used for the same thing. Rotating either only
 * changes keys from then on, which matters for nothing, because keys are only
 * ever compared within a day.
 */

const DERIVED_SECRET_LABEL = "torontoguessr:player-key:v1";

/** 128 bits: far past any chance of two players colliding in a day. */
const KEY_HEX_LENGTH = 32;

export interface PlayerKeys {
  ipKey: string | null;
  clientKey: string | null;
}

export const NO_PLAYER_KEYS: PlayerKeys = { ipKey: null, clientKey: null };

/** The secret player keys are made with, or null when there is none to use. */
export function getPlayerKeySecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const explicit = env.PLAYER_KEY_SECRET?.trim();
  if (explicit) {
    return explicit;
  }

  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    return null;
  }

  return createHmac("sha256", serviceRoleKey)
    .update(DERIVED_SECRET_LABEL, "utf8")
    .digest("hex");
}

/**
 * The 8 groups of an IPv6 address, or null when it is not one.
 *
 * Written out rather than pulled from a library because only this needs it: it
 * expands "::", drops a zone ("%en0"), and counts an embedded dotted IPv4 tail
 * as the two groups it stands for.
 */
function expandIpv6(address: string): string[] | null {
  const withoutZone = address.split("%")[0] ?? "";
  if (!isIPv6(withoutZone)) {
    return null;
  }

  const toGroups = (part: string): string[] => {
    if (!part) {
      return [];
    }
    const groups = part.split(":");
    const last = groups[groups.length - 1] ?? "";
    if (isIPv4(last)) {
      const [a, b, c, d] = last.split(".").map((octet) => Number(octet));
      groups.splice(
        groups.length - 1,
        1,
        ((a! << 8) | b!).toString(16),
        ((c! << 8) | d!).toString(16)
      );
    }
    return groups;
  };

  const [head = "", tail] = withoutZone.split("::");
  const headGroups = toGroups(head);
  if (tail === undefined) {
    return headGroups.length === 8 ? headGroups : null;
  }
  const tailGroups = toGroups(tail);
  const missing = 8 - headGroups.length - tailGroups.length;
  if (missing < 1) {
    return null;
  }
  return [...headGroups, ...Array<string>(missing).fill("0"), ...tailGroups];
}

/**
 * The part of an address that names one subscriber, or null when there is no
 * usable address.
 *
 * An IPv4 address as is. An IPv6 address cut to its /64, because a home or phone
 * connection is handed a whole /64 and the device picks new addresses inside it
 * freely (privacy extensions), so the full address would be a new "player" every
 * so often for nobody's benefit. An IPv4 address carried in IPv6 form
 * (::ffff:a.b.c.d) is treated as the IPv4 address it is.
 */
export function normalizeIp(address: string | null | undefined): string | null {
  const value = address?.trim();
  if (!value || value === "unknown") {
    return null;
  }

  if (isIPv4(value)) {
    return value;
  }

  const groups = expandIpv6(value);
  if (!groups) {
    return null;
  }

  const normalized = groups.map((group) => Number.parseInt(group, 16));
  const isMappedIpv4 =
    normalized.slice(0, 5).every((group) => group === 0) &&
    normalized[5] === 0xffff;
  if (isMappedIpv4) {
    const high = normalized[6]!;
    const low = normalized[7]!;
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
  }

  return `${normalized
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::/64`;
}

/** One keyed hash: which kind of value, which Toronto day, and the value. */
export function playerKey(
  secret: string,
  dateKey: string,
  kind: "ip" | "client",
  value: string
): string {
  return createHmac("sha256", secret)
    .update(`${kind}:${dateKey}:${value}`, "utf8")
    .digest("hex")
    .slice(0, KEY_HEX_LENGTH);
}

/**
 * The keys to store on a new game. Either key is null when there is nothing to
 * key it by (no usable address, a browser that sent no id), and both are null
 * when there is no secret, so an unconfigured backend stores nothing rather than
 * something reversible.
 */
export function resolvePlayerKeys({
  ip,
  clientId,
  now = new Date(),
  secret = getPlayerKeySecret(),
}: {
  ip: string | null | undefined;
  clientId: string | null | undefined;
  now?: Date;
  secret?: string | null;
}): PlayerKeys {
  if (!secret) {
    return NO_PLAYER_KEYS;
  }

  const dateKey = torontoDateKey(now);
  const address = normalizeIp(ip);
  const browser = clientId?.trim() || null;

  return {
    ipKey: address ? playerKey(secret, dateKey, "ip", address) : null,
    clientKey: browser ? playerKey(secret, dateKey, "client", browser) : null,
  };
}

/** The keys for the game a request is starting. */
export function readPlayerKeys(
  request: IncomingMessage,
  now: Date = new Date()
): PlayerKeys {
  return resolvePlayerKeys({
    ip: clientIp(request),
    clientId: readClientId(request),
    now,
  });
}

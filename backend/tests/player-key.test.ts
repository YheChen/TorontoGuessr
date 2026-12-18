import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import {
  getPlayerKeySecret,
  normalizeIp,
  playerKey,
  readPlayerKeys,
  resolvePlayerKeys,
} from "../src/player-key.js";

const SECRET = "test-secret";
// 3 p.m. in Toronto on 2026-12-17 (EST, UTC-5).
const NOON_ISH = new Date("2026-12-17T20:00:00Z");

describe("normalizeIp", () => {
  it("keeps an IPv4 address as it is", () => {
    expect(normalizeIp("203.0.113.7")).toBe("203.0.113.7");
    expect(normalizeIp(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("has nothing to key when there is no usable address", () => {
    expect(normalizeIp(null)).toBeNull();
    expect(normalizeIp(undefined)).toBeNull();
    expect(normalizeIp("")).toBeNull();
    // What clientIp() answers when the request carries no address at all.
    // Keying it would make every such request one player.
    expect(normalizeIp("unknown")).toBeNull();
    expect(normalizeIp("not an address")).toBeNull();
    expect(normalizeIp("999.1.1.1")).toBeNull();
  });

  it("cuts IPv6 to the /64 a connection is handed", () => {
    expect(normalizeIp("2001:db8:aaaa:bbbb:1:2:3:4")).toBe(
      "2001:db8:aaaa:bbbb::/64"
    );
    // A device picking a new address inside its /64 is the same subscriber.
    expect(normalizeIp("2001:db8:aaaa:bbbb:ffff::9")).toBe(
      normalizeIp("2001:db8:aaaa:bbbb:1:2:3:4")
    );
    expect(normalizeIp("2001:db8:aaaa:bbbc::1")).not.toBe(
      normalizeIp("2001:db8:aaaa:bbbb::1")
    );
  });

  it("reads every spelling of the same IPv6 prefix the same way", () => {
    const expected = "2001:db8:0:1::/64";
    expect(normalizeIp("2001:db8:0:1::5")).toBe(expected);
    expect(normalizeIp("2001:0DB8:0000:0001:0:0:0:5")).toBe(expected);
    expect(normalizeIp("2001:db8::1:0:0:0:5")).toBe(expected);
    expect(normalizeIp("2001:db8:0:1::5%en0")).toBe(expected);
    expect(normalizeIp("2001:db8:0:1:0:0:1.2.3.4")).toBe(expected);
    expect(normalizeIp("::1")).toBe("0:0:0:0::/64");
  });

  it("treats an IPv4 address carried in IPv6 form as IPv4", () => {
    expect(normalizeIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(normalizeIp("::ffff:cb00:7107")).toBe("203.0.113.7");
  });
});

describe("playerKey", () => {
  it("is a fixed-length hex string that does not contain the value", () => {
    const key = playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7");
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("203");
  });

  it("is stable for the same inputs", () => {
    expect(playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7")).toBe(
      playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7")
    );
  });

  it("changes with the day, so it cannot follow anyone across days", () => {
    expect(playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7")).not.toBe(
      playerKey(SECRET, "2026-12-18", "ip", "203.0.113.7")
    );
  });

  it("changes with the secret, the kind and the value", () => {
    const base = playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7");
    expect(playerKey("other", "2026-12-17", "ip", "203.0.113.7")).not.toBe(base);
    expect(playerKey(SECRET, "2026-12-17", "client", "203.0.113.7")).not.toBe(base);
    expect(playerKey(SECRET, "2026-12-17", "ip", "203.0.113.8")).not.toBe(base);
  });
});

describe("resolvePlayerKeys", () => {
  it("keys both the address and the browser", () => {
    const keys = resolvePlayerKeys({
      ip: "203.0.113.7",
      clientId: "browser-1",
      now: NOON_ISH,
      secret: SECRET,
    });
    expect(keys.ipKey).toBe(playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7"));
    expect(keys.clientKey).toBe(
      playerKey(SECRET, "2026-12-17", "client", "browser-1")
    );
  });

  it("stores nothing without a secret, rather than something reversible", () => {
    expect(
      resolvePlayerKeys({
        ip: "203.0.113.7",
        clientId: "browser-1",
        now: NOON_ISH,
        secret: null,
      })
    ).toEqual({ ipKey: null, clientKey: null });
  });

  it("leaves out whichever part it has nothing for", () => {
    const keys = resolvePlayerKeys({
      ip: "unknown",
      clientId: "  ",
      now: NOON_ISH,
      secret: SECRET,
    });
    expect(keys).toEqual({ ipKey: null, clientKey: null });
  });

  it("turns over at midnight in Toronto, not UTC", () => {
    const keyAt = (iso: string) =>
      resolvePlayerKeys({
        ip: "203.0.113.7",
        clientId: null,
        now: new Date(iso),
        secret: SECRET,
      }).ipKey;
    // 11:59 p.m. and 12:00 a.m. Toronto time, EST.
    expect(keyAt("2026-12-18T04:59:00Z")).toBe(keyAt("2026-12-17T05:00:00Z"));
    expect(keyAt("2026-12-18T05:00:00Z")).not.toBe(keyAt("2026-12-18T04:59:00Z"));
  });
});

describe("getPlayerKeySecret", () => {
  it("prefers PLAYER_KEY_SECRET", () => {
    expect(
      getPlayerKeySecret({
        PLAYER_KEY_SECRET: " explicit ",
        SUPABASE_SERVICE_ROLE_KEY: "service",
      })
    ).toBe("explicit");
  });

  it("derives one from the service role key, without being that key", () => {
    const derived = getPlayerKeySecret({ SUPABASE_SERVICE_ROLE_KEY: "service" });
    expect(derived).toMatch(/^[0-9a-f]{64}$/);
    expect(derived).not.toContain("service");
    expect(getPlayerKeySecret({ SUPABASE_SERVICE_ROLE_KEY: "service" })).toBe(
      derived
    );
  });

  it("has none when neither is set", () => {
    expect(getPlayerKeySecret({})).toBeNull();
  });
});

describe("readPlayerKeys", () => {
  it("reads the forwarded address and the browser id header", () => {
    process.env.PLAYER_KEY_SECRET = SECRET;
    try {
      const request = {
        headers: {
          "x-forwarded-for": "203.0.113.7, 10.0.0.1",
          "x-client-id": "browser-1",
        },
        socket: {},
      } as unknown as IncomingMessage;
      expect(readPlayerKeys(request, NOON_ISH)).toEqual({
        ipKey: playerKey(SECRET, "2026-12-17", "ip", "203.0.113.7"),
        clientKey: playerKey(SECRET, "2026-12-17", "client", "browser-1"),
      });
    } finally {
      delete process.env.PLAYER_KEY_SECRET;
    }
  });
});

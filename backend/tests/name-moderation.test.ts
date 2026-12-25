import { describe, expect, it } from "vitest";
import { validateDisplayName } from "../src/display-name.js";
import { findNameProblem } from "../src/name-moderation.js";
import {
  resolveDefaultUsername,
  resolvePublicUsername,
  sanitizeUsername,
} from "../src/username-utils.js";

describe("findNameProblem", () => {
  it.each([
    "fuck",
    "F_u_C_k",
    "fuuuuck",
    "xx5h1txx",
    "s1ut",
    "b1tch_99",
    "Big_Cock",
    "BigCock",
    "coon99",
    "rape",
    "h1tler",
    "Nazi88",
    "white_power",
    "player1488",
    "KYS",
  ])("refuses %s as offensive", (name) => {
    expect(findNameProblem(name)).toBe("offensive");
  });

  it.each([
    "admin",
    "Admin_1",
    "TheAdmin",
    "adm1n",
    "Moderator7",
    "mod7",
    "T0rontoGuessr",
    "Toronto_Guessr",
    "GeoGuessr_HQ",
    "Goog1e",
    "CityOfToronto",
    "official_acct",
  ])("refuses %s as impersonation", (name) => {
    expect(findNameProblem(name)).toBe("impersonation");
  });

  it.each([
    "Yanzhen",
    "Scunthorpe",
    "Hancock",
    "raccoon",
    "spicy_ramen",
    "grapes",
    "torpedo",
    "Janus",
    "analyst",
    "document",
    "therapist",
    "shiitake",
    "Ashkenazi",
    "saltwater",
    "Niger",
    "Montenegro",
    "badminton",
    "modern",
    "Toronto6",
    "Guest 1234",
    "Guestimate",
    "CN_Tower",
    "Dickson",
    "Pakistan",
    "swanky",
  ])("allows %s", (name) => {
    expect(findNameProblem(name)).toBeNull();
  });
});

describe("where the rules apply", () => {
  it("covers account names, which had no profanity check", () => {
    const offensive = validateDisplayName("sh1t_head");
    expect(offensive.ok ? "" : offensive.reason).toMatch(/not allowed/);
    const posing = validateDisplayName("Toronto_Guessr");
    expect(posing.ok ? "" : posing.reason).toMatch(/reserved/);
  });

  it("answers a refused leaderboard or lobby name with a 400", () => {
    for (const name of ["admin", "fuck", "<b>x</b>"]) {
      expect(() => sanitizeUsername(name)).toThrow(
        expect.objectContaining({ statusCode: 400 })
      );
    }
  });

  it("hides a stored name the rules now refuse, but not from admins", () => {
    expect(resolvePublicUsername("fuck", "game-1")).toMatch(/^Guest \d{4}$/);
    expect(resolvePublicUsername("Yanzhen", "game-1")).toBe("Yanzhen");
    expect(resolvePublicUsername("Guest 0042", "game-1")).toBe("Guest 0042");
    expect(resolveDefaultUsername("fuck", "game-1")).toBe("fuck");
  });
});

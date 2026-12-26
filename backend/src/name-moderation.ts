/**
 * What nobody may call themselves in public.
 *
 * Two kinds of name are refused: offensive ones, and ones that pose as the
 * people or companies behind the site. Every name a player types goes through
 * here before it is saved (display-name.ts, username-utils.ts), and the public
 * leaderboard checks again when it renders, because names saved before a rule
 * existed are still in the database.
 *
 * A word list never catches everything. It keeps the obvious cases off the
 * board; the rest is what the moderation clause in the terms is for.
 *
 * Kept pure so every rule is unit testable.
 */

export type NameProblem = "offensive" | "impersonation";

/**
 * Refused anywhere in a name, however it is spaced, spelled or stretched.
 * Only words long or distinctive enough not to hide inside ordinary ones.
 */
const BLOCKED_ANYWHERE = [
  "asshole",
  "bastard",
  "biatch",
  "bigdick",
  "bitch",
  "blowjob",
  "boobs",
  "childporn",
  "cocksuck",
  "cunt",
  "dickhead",
  "dildo",
  "faggot",
  "fuck",
  "gestapo",
  "handjob",
  "heilhitler",
  "hitler",
  "jizz",
  "kaffir",
  "killyourself",
  "mydick",
  "molester",
  "nazi",
  "nigga",
  "nigger",
  "paedophile",
  "pedophile",
  "penis",
  "porn",
  "pussy",
  "raghead",
  "rapist",
  "retard",
  "shit",
  "siegheil",
  "slut",
  "towelhead",
  "tranny",
  "vagina",
  "wetback",
  "whitepower",
  "whore",
];

/**
 * Refused only as a word of its own ("Big_Cock", "coon99"), because these sit
 * inside ordinary names and words: Hancock, raccoon, spicy, grape, torpedo.
 */
const BLOCKED_WORDS = [
  "anal",
  "anus",
  "beaner",
  "chink",
  "clit",
  "cock",
  "coon",
  "cum",
  "dyke",
  "fag",
  "gook",
  "injun",
  "jap",
  "kike",
  "kkk",
  "kys",
  "negro",
  "paki",
  "pedo",
  "rape",
  "spic",
  "squaw",
  "tits",
  "twat",
  "wank",
  "wanker",
];

/** Ordinary words that contain a blocked one. Removed before matching. */
const INNOCENT_WORDS = [
  "ashkenazi",
  "matsushita",
  "retardant",
  "scunthorpe",
  "shiitake",
  "shitake",
  "therapist",
];

/** Hate symbols written as digits, matched before digits become letters. */
const BLOCKED_NUMBERS = /1488/;

/** This site, and the organisations players could mistake a name for. */
const PROTECTED_BRANDS = [
  "cityoftoronto",
  "geoguesser",
  "geoguessr",
  "google",
  "torontoguesser",
  "torontoguessr",
];

/** Staff titles, refused as any word of a name. */
const STAFF_WORDS = ["admin", "administrator", "moderator", "official"];

/** Titles that are fine inside a longer name, refused on their own ("mod7"). */
const STAFF_NAMES = ["mod", "owner", "staff", "support", "system"];

const LEET: Record<string, string> = {
  "0": "o",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "9": "g",
};

/** Both readings of a name, since a 1 stands in for an i or for an l. */
function readings(value: string): string[] {
  const lower = value.toLowerCase().replace(/[0345789]/g, (d) => LEET[d] ?? d);
  return [lower.replace(/1/g, "i"), lower.replace(/1/g, "l")].map((reading) =>
    reading.replace(/[^a-z]/g, "")
  );
}

/**
 * A pattern that also matches stretched spellings ("fuuuck") without matching
 * shorter ones: "nigger" keeps needing two g's, so Niger is still a country.
 */
function stretched(word: string): string {
  return word.replace(/(.)\1*/g, (run, letter: string) =>
    `${letter}{${run.length},}`
  );
}

const anywhere = (words: readonly string[]) =>
  new RegExp(words.map(stretched).join("|"));
const wholeWord = (words: readonly string[]) =>
  new RegExp(`^(?:${words.map(stretched).join("|")})s*$`);

const OFFENSIVE_ANYWHERE = anywhere(BLOCKED_ANYWHERE);
const OFFENSIVE_WORD = wholeWord(BLOCKED_WORDS);
const INNOCENT = new RegExp(INNOCENT_WORDS.join("|"), "g");
const BRAND_ANYWHERE = anywhere(PROTECTED_BRANDS);
const STAFF_WORD = wholeWord(STAFF_WORDS);
const STAFF_NAME = wholeWord(STAFF_NAMES);

/** Digits around a word are decoration: "coon99" is still that word. */
function trimDigits(value: string): string {
  return value.replace(/^\d+|\d+$/g, "");
}

/** The words of a name, split at underscores, spaces and camelCase. */
function words(name: string): string[] {
  const parts = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  return [name, ...parts].flatMap((part) => [
    ...readings(part),
    ...readings(trimDigits(part)),
  ]);
}

/** Why a name may not be used, or null when it is fine. */
export function findNameProblem(name: string): NameProblem | null {
  const whole = readings(name);
  const parts = words(name);

  if (
    BLOCKED_NUMBERS.test(name) ||
    whole.some((r) => OFFENSIVE_ANYWHERE.test(r.replace(INNOCENT, " "))) ||
    parts.some((part) => OFFENSIVE_WORD.test(part))
  ) {
    return "offensive";
  }

  if (
    whole.some((r) => BRAND_ANYWHERE.test(r)) ||
    parts.some((part) => STAFF_WORD.test(part)) ||
    [...whole, ...readings(trimDigits(name))].some((r) => STAFF_NAME.test(r))
  ) {
    return "impersonation";
  }

  return null;
}

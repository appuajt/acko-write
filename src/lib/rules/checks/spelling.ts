import nspell from "nspell";
import aff from "../../../../node_modules/dictionary-en-gb/index.aff?raw";
import dic from "../../../../node_modules/dictionary-en-gb/index.dic?raw";
import ackoDictionary from "../acko-dictionary.txt?raw";
import domainWords from "../domain-words.txt?raw";
import { BRITISH_SPELLING, COMMON_TYPOS } from "../data";
import type { CheckFn, Finding } from "../types";
import { makeFinding, matchCase } from "../util";

type Speller = ReturnType<typeof nspell>;

/** Words from acko-dictionary.txt: one per line, "#" starts a note. */
const ACKO_WORDS = ackoDictionary
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

/** Words the style guide itself uses, for choosing between equally close fixes. */
const DOMAIN_WORDS = new Set(
  domainWords.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")),
);

/** Every string one edit away: a letter dropped, swapped, changed or added. */
function editsOfOne(word: string): string[] {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const out: string[] = [];
  for (let i = 0; i <= word.length; i += 1) {
    if (i < word.length) out.push(word.slice(0, i) + word.slice(i + 1));
    if (i < word.length - 1) out.push(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
    for (const letter of letters) {
      if (i < word.length) out.push(word.slice(0, i) + letter + word.slice(i + 1));
      out.push(word.slice(0, i) + letter + word.slice(i));
    }
  }
  return out;
}

/** Below this length an unknown word is far more likely an abbreviation than a
 *  typo — "mins", "kms" — and short words have so many near neighbours that
 *  the suggested "correction" is usually absurd ("mins" → "bins"). Typos in
 *  short words that people really make are covered by COMMON_TYPOS instead. */
const MIN_LENGTH_TO_FLAG = 5;

/** British English — the guide asks for "authorise", "colour", "cancelled". The
 *  dictionary is built once on first use; it takes well under 100ms. */
let speller: Speller | null = null;
function getSpeller(): Speller {
  if (!speller) {
    speller = nspell(aff, dic);
    for (const word of ACKO_WORDS) speller.add(word);
  }
  return speller;
}

/** Words the dedicated British-spelling rule already handles. */
const HANDLED_ELSEWHERE = new Set(BRITISH_SPELLING.map((swap) => swap.find));

/** Prefixes that attach to a whole word without changing its spelling. */
const PREFIXES = [
  "re", "un", "non", "pre", "post", "over", "under", "out", "sub", "multi",
  "co", "anti", "inter", "self", "mis", "semi", "cross",
];

/** "rebooking" is "re" + "booking". A dictionary can't list every such word, and
 *  guessing at one gives absurd corrections ("rebooking" → "recooking"). So a
 *  word is valid when a common prefix plus a real word accounts for it. A typo
 *  like "recieve" isn't caught by this, because "cieve" isn't a word. */
function pluralOfKnownWord(word: string, checker: Speller): boolean {
  const lower = word.toLowerCase();
  // A plural of a word the dictionary knows ("coverages"):
  // the dictionary lists many nouns only in the singular.
  if (lower.length >= 6 && lower.endsWith("s") && !lower.endsWith("ss")) {
    if (checker.correct(lower.slice(0, -1))) return true;
    // "-es" is only a plural after s, x, z, ch or sh: "boxes", "taxes", not "mintes".
    if (/(?:s|x|z|ch|sh)es$/.test(lower) && checker.correct(lower.slice(0, -2))) return true;
  }
  return false;
}

function builtFromKnownWord(word: string, checker: Speller): boolean {
  const lower = word.toLowerCase();
  if (pluralOfKnownWord(word, checker)) return true;
  return PREFIXES.some((prefix) => {
    if (!lower.startsWith(prefix)) return false;
    const rest = lower.slice(prefix.length).replace(/^-/, "");
    return rest.length >= 4 && checker.correct(rest);
  });
}

/** Damerau-Levenshtein: a swapped pair of letters ("recieve") costs one edit. */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => [i, ...Array(cols - 1).fill(0)]);
  for (let j = 0; j < cols; j += 1) d[0][j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

const sortedLetters = (word: string) => [...word.toLowerCase()].sort().join("");
const sameLetters = (a: string, b: string) => sortedLetters(a) === sortedLetters(b);

/** Spans a spell checker must leave alone: placeholders, URLs, emails. */
function protectedSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  const patterns = [/\{[^}]*\}/g, /<[^>]*>/g, /https?:\/\/\S+/g, /\S+@\S+\.\S+/g, /\[[^\]]*\]/g];
  for (const pattern of patterns) {
    let hit: RegExpExecArray | null;
    while ((hit = pattern.exec(text)) !== null) spans.push([hit.index, hit.index + hit[0].length]);
  }
  return spans;
}

const WORD = /[\p{L}][\p{L}'’-]*[\p{L}]|[\p{L}]/gu;

/**
 * Spelling.
 *
 * The risk with any spell checker is crying wolf on names, codes and jargon, so
 * this one is deliberately conservative. A word is only flagged when it's
 * lowercase, not in the dictionary, AND there is a close correction — which
 * separates "recieve" (a typo) from "teleconsultation" (a word we don't know).
 * Capitalised words are assumed to be names, since "Rahul" and "Detials" can't
 * be told apart by capitalisation; that's the price of not flagging people.
 */
export const checkSpelling: CheckFn = (text) => {
  const findings: Finding[] = [];
  const skip = protectedSpans(text);
  const checker = getSpeller();

  let match: RegExpExecArray | null;
  WORD.lastIndex = 0;
  while ((match = WORD.exec(text)) !== null) {
    const token = match[0];
    const start = match.index;
    const end = start + token.length;

    if (skip.some(([from, to]) => start >= from && start < to)) continue;
    // Codes and IDs like KA13AH9287 — letters welded to digits or underscores.
    if (/[\d_]/.test(text[start - 1] ?? "") || /[\d_]/.test(text[end] ?? "")) continue;

    const bare = token.replace(/['’]s$/i, "");
    if (bare.length <= 2) continue;
    if (bare === bare.toUpperCase()) continue; // acronyms: IDV, NCB, PUC

    const known = COMMON_TYPOS[bare.toLowerCase()];
    if (known) {
      findings.push(
        makeFinding({
          ruleId: `spelling:${bare.toLowerCase()}`,
          category: "spelling",
          severity: "error",
          message: `"${bare}" looks misspelled`,
          guideRef: "Spelling — British English dictionary",
          start,
          end: start + bare.length,
          text: bare,
          suggestion: matchCase(bare, known),
          autoFixable: false,
        }),
      );
      continue;
    }

    if (/[a-z][A-Z]/.test(bare)) continue; // FASTag, iPhone

    // A capital means a name or brand — but only for the part it's on. In
    // "Pre-exsiting" the capital is just the start of the sentence.
    const startsCapital = bare[0] === bare[0].toUpperCase();
    if (startsCapital && !/[-–]/.test(bare)) continue;

    // Hyphenated compounds are valid when every part is.
    const parts = bare
      .split(/[-–]/)
      .filter((part) => part.length > 2)
      .filter((_part, index) => !(startsCapital && index === 0));
    const pieces = parts.length > 0 ? parts : startsCapital ? [] : [bare];

    for (const piece of pieces) {
      if (piece[0] === piece[0].toUpperCase() || checker.correct(piece)) continue;
      // A plural is a plural even when the singular is also a word the guide uses.
      if (pluralOfKnownWord(piece, checker)) continue;
      // "rebooking" is "re" + "booking", but "reejected" is a typo that happens to
      // start with "re" + a word. If a word the guide itself uses is one edit
      // away, it's the typo reading that wins.
      if (
        builtFromKnownWord(piece, checker) &&
        !editsOfOne(piece.toLowerCase()).some((w) => DOMAIN_WORDS.has(w) && checker.correct(w))
      ) {
        continue;
      }
      if (piece.length < MIN_LENGTH_TO_FLAG) continue;
      if (HANDLED_ELSEWHERE.has(piece.toLowerCase())) continue;

      // The dictionary's first suggestion isn't always the nearest ("docments" →
      // "docents" ahead of "documents"), so take the closest, keeping its order
      // as the tie-break.
      // The dictionary's own suggestions miss real words ("exsiting" never offers
      // "existing"), so every one-edit neighbour that is a word joins the pool.
      const lower = piece.toLowerCase();
      const pool = [...new Set([...checker.suggest(piece), ...editsOfOne(lower).filter((w) => checker.correct(w))])];
      const close = pool
        // A typo is never fixed by adding an apostrophe, space or hyphen
        // ("notificationcs" → "notification's" turns a plural into a possessive).
        .filter((candidate) => /^[A-Za-z]+$/.test(candidate) || /['\s-]/.test(piece))
        .map((candidate) => ({
          candidate,
          distance: editDistance(piece.toLowerCase(), candidate.toLowerCase()),
        }))
        .filter((entry) => entry.distance <= 2)
        // Among equally close words: one the guide itself uses ("expires", not
        // "express"), then the same letters in a different order — the likeliest
        // slip ("detials" → "details", not "denials").
        .sort(
          (a, b) =>
            a.distance - b.distance ||
            Number(!DOMAIN_WORDS.has(a.candidate.toLowerCase())) - Number(!DOMAIN_WORDS.has(b.candidate.toLowerCase())) ||
            // a typo that still ends in "s" or "d" is most likely the plural or past form
            Number(a.candidate.slice(-1) !== piece.slice(-1)) - Number(b.candidate.slice(-1) !== piece.slice(-1)) ||
            Number(!sameLetters(piece, a.candidate)) - Number(!sameLetters(piece, b.candidate)),
        )[0]?.candidate;
      if (!close) continue;

      const offset = token.toLowerCase().indexOf(piece.toLowerCase());
      const from = start + Math.max(offset, 0);
      findings.push(
        makeFinding({
          ruleId: `spelling:${piece.toLowerCase()}`,
          category: "spelling",
          severity: "error",
          message: `"${piece}" looks misspelled`,
          guideRef: "Spelling — British English dictionary",
          start: from,
          end: from + piece.length,
          text: piece,
          suggestion: matchCase(piece, close),
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
};

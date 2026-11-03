import { KNOWN_ABBREVIATIONS, MONTHS, NUMBER_WORDS, PROTECTED_TERMS } from "../data";
import type { CheckFn, Finding } from "../types";
import { makeFinding, phraseRegex } from "../util";

/** Numbers > "₹5 lakh" not "₹5 lakhs" — never pluralise */
export const checkLakhCrore: CheckFn = (text) => {
  const findings: Finding[] = [];
  const regex = /\b(lakhs|crores)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const singular = match[0].slice(0, -1);
    findings.push(
      makeFinding({
        ruleId: "numbers:plural-lakh-crore",
        category: "format",
        severity: "error",
        message: `Never pluralise lakh or crore — use "${singular}"`,
        guideRef: "Grammar and style > Numbers",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: singular,
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/** Numbers > Currency: ₹ with no space */
export const checkCurrencySpacing: CheckFn = (text) => {
  const findings: Finding[] = [];
  const regex = /₹\s+(?=[\d])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "numbers:currency-spacing",
        category: "format",
        severity: "warning",
        message: "Use ₹ with no space before the amount",
        guideRef: "Grammar and style > Numbers",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: "₹",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/** What a spelled-out number must be sitting in front of to count as a quantity.
 *  "Renew in two minutes" is a duration; "two-wheeler" and "no one" aren't. */
const QUANTITY_UNIT =
  "(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|" +
  "per\\s?cent|percent|lakhs?|crores?|rupees?|km|kms|kilomet(?:er|re)s?)";

/** "five working days", "three business days" — a qualifier between number and unit. */
const DAY_QUALIFIER = "(?:working|business|calendar)";

/** "one" is far more often a pronoun than a number — "no one", "one of the best",
 *  "choose one" — so it only counts when a preposition makes the duration plain. */
const DURATION_LEAD = /\b(?:in|within|after|for|every|per|than|over|under|about|around|nearly|just|only|by)\s+$/i;

/**
 * Numbers > Always use numerals, never spell out numbers.
 *
 * The guide's rule is about quantities: amounts, durations, percentages. It does
 * not make every appearance of the word "one" or "two" an error, so this only
 * fires when the number is counting a unit — and ignores "two-wheeler",
 * "no one", "one or two", "choose one" and the like.
 */
export const checkSpelledNumbers: CheckFn = (text) => {
  const findings: Finding[] = [];

  for (const [word, numeral] of Object.entries(NUMBER_WORDS)) {
    const pattern = new RegExp(`\\b${word}\\s+(?=(?:${DAY_QUALIFIER}\\s+)?${QUANTITY_UNIT}\\b)`, "gi");
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(text)) !== null) {
      if (word === "one" && !DURATION_LEAD.test(text.slice(0, match.index))) continue;

      const spelled = match[0].trimEnd();
      findings.push(
        makeFinding({
          ruleId: `numbers:spelled:${word}`,
          category: "format",
          severity: "suggestion",
          message: `Use numerals — "${numeral}" instead of "${spelled}"`,
          guideRef: "Grammar and style > Numbers",
          start: match.index,
          end: match.index + spelled.length,
          text: spelled,
          suggestion: numeral,
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
};

/** Dates > No ordinal suffixes. Only fires next to a month, so "1st place" is left alone. */
export const checkOrdinalDates: CheckFn = (text) => {
  const findings: Finding[] = [];
  const monthAlt = MONTHS.join("|");
  const regex = new RegExp(`\\b(\\d{1,2})(st|nd|rd|th)\\b(?=\\s+(?:of\\s+)?(?:${monthAlt})\\b)`, "gi");
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "dates:ordinal-suffix",
        category: "format",
        severity: "warning",
        message: `Drop the ordinal suffix — write "${match[1]}", not "${match[0]}"`,
        guideRef: "Grammar and style > Dates and time",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: match[1],
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/** Dates > "24 Jun 2026" — abbreviated month, no comma before the year */
export const checkDateComma: CheckFn = (text) => {
  const findings: Finding[] = [];
  const monthAlt = MONTHS.join("|");
  const regex = new RegExp(`\\b(${monthAlt})(,)\\s*(?=\\d{4}\\b)`, "gi");
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const commaIndex = match.index + match[1].length;
    findings.push(
      makeFinding({
        ruleId: "dates:comma-before-year",
        category: "format",
        severity: "warning",
        message: "No comma between the month and the year",
        guideRef: "Grammar and style > Dates and time",
        start: commaIndex,
        end: commaIndex + 1,
        text: ",",
        suggestion: "",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

const NO_FULL_STOP_LABEL: Record<string, string> = {
  heading: "a heading",
  cta: "a button",
  helper: "helper text or a label",
};

/** Punctuation > No full stops at the end of headings, subtext, buttons or labels.
 *
 *  The rule is about short phrases. Two or more sentences are prose, and the
 *  full stops are what separate them — dropping the last one would leave
 *  "Apps may use these to highlight alarms" fused onto the sentence before it. */
export const checkTrailingFullStop: CheckFn = (text, contentType) => {
  const subject = NO_FULL_STOP_LABEL[contentType];
  if (!subject) return [];

  const trimmed = text.trimEnd();
  if (!trimmed.endsWith(".") || trimmed.endsWith("..")) return [];

  const sentenceCount = trimmed.split(/[.!?]+/).filter((s) => s.trim()).length;
  if (sentenceCount > 1) return [];

  const index = trimmed.length - 1;
  return [
    makeFinding({
      ruleId: "punctuation:trailing-full-stop",
      category: "punctuation",
      severity: "warning",
      message: `No full stop at the end of ${subject}`,
      guideRef: "Grammar and style > Punctuation",
      start: index,
      end: index + 1,
      text: ".",
      suggestion: "",
      autoFixable: true,
    }),
  ];
};

/** CTAs > No punctuation, apostrophes are the only exception */
export const checkCtaPunctuation: CheckFn = (text, contentType) => {
  if (contentType !== "cta") return [];
  const findings: Finding[] = [];
  const regex = /[!?,:;]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "cta:punctuation",
        category: "punctuation",
        severity: "warning",
        message: "Buttons carry no punctuation — apostrophes are the only exception",
        guideRef: "Component rules > CTAs",
        start: match.index,
        end: match.index + 1,
        text: match[0],
        suggestion: "",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

const SERIOUS_TYPES = ["error", "loading", "helper"];

/** Punctuation > Exclamation marks never in claims, payments, errors */
export const checkExclamation: CheckFn = (text, contentType) => {
  if (!SERIOUS_TYPES.includes(contentType)) return [];
  const index = text.indexOf("!");
  if (index === -1) return [];
  return [
    makeFinding({
      ruleId: "punctuation:exclamation",
      category: "punctuation",
      severity: "error",
      message: "No exclamation marks in errors, payments, claims or health copy",
      guideRef: "Grammar and style > Punctuation",
      start: index,
      end: index + 1,
      text: "!",
      suggestion: ".",
      autoFixable: false,
    }),
  ];
};

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

/** Punctuation > Emojis never in claims, health, accidents, payments, emergencies */
export const checkEmoji: CheckFn = (text, contentType) => {
  if (contentType === "generic" || contentType === "body") return [];
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = EMOJI.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "punctuation:emoji",
        category: "punctuation",
        severity: "warning",
        message: "Keep emojis out of in-product copy — they belong in low-risk channels only",
        guideRef: "Grammar and style > Punctuation",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: "",
        autoFixable: false,
      }),
    );
  }
  EMOJI.lastIndex = 0;
  return findings;
};

/** Punctuation > Ellipses only for loading states */
export const checkEllipsis: CheckFn = (text, contentType) => {
  if (contentType === "loading") return [];
  const index = text.search(/\.{3}|…/);
  if (index === -1) return [];
  return [
    makeFinding({
      ruleId: "punctuation:ellipsis",
      category: "punctuation",
      severity: "suggestion",
      message: "Ellipses belong in loading states only, never to trail off",
      guideRef: "Grammar and style > Punctuation",
      start: index,
      end: index + (text.slice(index).startsWith("…") ? 1 : 3),
      text: text.slice(index).startsWith("…") ? "…" : "...",
      suggestion: "",
      autoFixable: false,
    }),
  ];
};

/** Casing > The pronoun "I" is always capitalised. */
export const checkLowercaseI: CheckFn = (text) => {
  const findings: Finding[] = [];
  const regex = /(?<![A-Za-z'’])i(?![A-Za-z'’])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "casing:lowercase-i",
        category: "casing",
        severity: "error",
        message: 'Capitalise the pronoun — "I", not "i"',
        guideRef: "Grammar and style > Casing",
        start: match.index,
        end: match.index + 1,
        text: "i",
        suggestion: "I",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/** Grammar — doubled spaces and spaces before punctuation read as sloppy. */
export const checkSpacing: CheckFn = (text) => {
  const findings: Finding[] = [];
  const regex = /\s+([,.;:!?])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "punctuation:space-before",
        category: "punctuation",
        severity: "warning",
        message: `No space before "${match[1]}"`,
        guideRef: "Grammar and style > Punctuation",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        suggestion: match[1],
        autoFixable: true,
      }),
    );
  }
  return findings;
};

const CASING_TYPES = ["heading", "cta"];

/** Casing > Sentence case everywhere, title case for proper nouns only */
export const checkSentenceCase: CheckFn = (text, contentType) => {
  if (!CASING_TYPES.includes(contentType)) return [];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return [];

  // A lowercase word means the author is already writing sentence case, so the
  // capitals are proper nouns — "Hospitalisation of John Turnus" is correct, and
  // lowercasing it would wreck someone's name. Only an unbroken run of capitals
  // is unambiguously Title Case.
  const hasLowercaseWord = words.slice(1).some((word) => {
    const bare = word.replace(/[^A-Za-z]/g, "");
    return bare.length > 0 && bare[0] === bare[0].toLowerCase();
  });
  if (hasLowercaseWord) return [];

  // Spans of recognised industry terms, which stay capitalised.
  const protectedRanges: [number, number][] = [];
  for (const term of PROTECTED_TERMS) {
    const regex = phraseRegex(term);
    let hit: RegExpExecArray | null;
    while ((hit = regex.exec(text)) !== null) {
      protectedRanges.push([hit.index, hit.index + hit[0].length]);
    }
  }
  const isProtected = (index: number) =>
    protectedRanges.some(([from, to]) => index >= from && index < to);

  const offenders: { word: string; index: number }[] = [];
  let cursor = 0;
  words.forEach((word, i) => {
    const index = text.indexOf(word, cursor);
    cursor = index + word.length;
    if (i === 0) return;
    if (isProtected(index)) return;
    const bare = word.replace(/[^A-Za-z]/g, "");
    if (!bare) return;
    if (KNOWN_ABBREVIATIONS.some((abbr) => abbr.toLowerCase() === bare.toLowerCase())) return;
    if (bare === bare.toUpperCase()) return; // acronym
    if (bare[0] === bare[0].toUpperCase()) offenders.push({ word, index });
  });

  // One capitalised word is most likely a proper noun; two or more reads as Title Case.
  if (offenders.length < 2) return [];
  const first = offenders[0];
  const last = offenders[offenders.length - 1];
  return [
    makeFinding({
      ruleId: "casing:sentence-case",
      category: "casing",
      severity: "warning",
      message: "Use sentence case — capitalise only the first letter and any proper nouns",
      guideRef: "Grammar and style > Casing",
      start: first.index,
      end: last.index + last.word.length,
      text: text.slice(first.index, last.index + last.word.length),
      alternative: offenders.reduce(
        (acc, o) => acc.slice(0, o.index) + o.word.charAt(0).toLowerCase() + acc.slice(o.index + 1),
        text,
      ),
      autoFixable: false,
    }),
  ];
};

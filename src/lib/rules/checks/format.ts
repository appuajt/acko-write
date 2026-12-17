import { KNOWN_ABBREVIATIONS, MONTHS, NUMBER_WORDS, PROTECTED_TERMS } from "../data";
import type { CheckFn, Finding } from "../types";
import { loadingWording } from "../../loadingCue";
import { makeFinding, phraseRegex } from "../util";
import { findPolicyNames } from "../policyNames";

/**
 * Grammar and style > Numbers > Lakh and crore: "Never pluralise in amounts:
 * ₹5 lakh, not ₹5 lakhs". Only an amount counts — "lakhs of people" isn't one —
 * so the plural has to follow a number.
 */
export const checkLakhCrore: CheckFn = (text) => {
  const findings: Finding[] = [];
  const regex = /(\d[\d.,]*(?:\s*[–-]\s*\d[\d.,]*)?\s*)(lakhs|crores)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const word = match[2];
    const at = match.index + match[1].length;
    const singular = word.slice(0, -1);
    findings.push(
      makeFinding({
        ruleId: "numbers:plural-lakh-crore",
        category: "format",
        severity: "error",
        message: `Never pluralise lakh or crore in amounts — use "${singular}"`,
        guideRef: "Foundations > Styles and standards > Lakh and crore",
        start: at,
        end: at + word.length,
        text: word,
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
        guideRef: "Foundations > Styles and standards > Currency",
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
const MEASURE_UNIT =
  "(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|" +
  "per\\s?cent|percent|lakhs?|crores?|rupees?|km|kms|kilomet(?:er|re)s?)";
/** Things people count in a form or a claim. "three documents", but never "one
 *  policy away" — "one" is a figure only when it measures something. */
const COUNTED_NOUN =
  "(?:documents?|steps?|members?|nominees?|claims?|polic(?:y|ies)|vehicles?|cars?|bikes?|hospitals?|plans?|options?|travell?ers?|photos?|pages?)";
const QUANTITY_UNIT = `(?:${MEASURE_UNIT}|${COUNTED_NOUN})`;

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
    const unit = word === "one" ? MEASURE_UNIT : QUANTITY_UNIT;
    const pattern = new RegExp(`\\b${word}\\s+(?=(?:${DAY_QUALIFIER}\\s+)?${unit}\\b)`, "gi");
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
          guideRef: "Foundations > Styles and standards > Numbers",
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
        severity: "error",
        message: `Drop the ordinal suffix — write "${match[1]}", not "${match[0]}"`,
        guideRef: "Foundations > Styles and standards > Dates",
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
        severity: "error",
        message: "No comma between the month and the year",
        guideRef: "Foundations > Styles and standards > Dates",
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
  subtext: "subtext",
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
  // Helper text is written in sentences ("This plan has a 30-day waiting
  // period."), so only a bare label gets the rule.
  if (contentType === "helper" && text.trim().split(/\s+/).length > 4) return [];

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
      guideRef: "Foundations > Styles and standards > Full stops",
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
    // Deleting a mark at the very end is safe. In the middle it joins two phrases
    // into a run-on ("Set it up, it's free" would become "Set it up its free"),
    // so there's no mechanical fix, only the rule and, where the pattern is
    // known, a proper rewrite.
    const atEnd = text.slice(match.index + 1).trim() === "";
    const rewrite = atEnd ? undefined : rewriteJoinedPhrases(text);
    findings.push(
      makeFinding({
        ruleId: "cta:punctuation",
        category: "punctuation",
        severity: "warning",
        message: "Buttons carry no punctuation — apostrophes are the only exception",
        guideRef: "Patterns and components > CTAs > No punctuation",
        start: match.index,
        end: match.index + 1,
        text: match[0],
        suggestion: atEnd ? "" : undefined,
        alternative: rewrite,
        autoFixable: atEnd,
      }),
    );
  }
  return findings;
};

/** "Set it up, it's free" says the same as "Set it up for free". Only this one
 *  pattern is rewritten; any other two-part button is left for a person. */
function rewriteJoinedPhrases(text: string): string | undefined {
  const free = /^(.+?),\s*(?:it['’]?s|it is)\s+(free)\s*$/i.exec(text.trim());
  return free ? `${free[1].trim()} for ${free[2]}` : undefined;
}

const SERIOUS_TYPES = ["error", "success", "empty", "alert", "loading", "helper"];

/** Topics where the guide wants calm: "Never in claims, health, accidents,
 *  payments, errors, or rejections. Even positive product confirmations (payment
 *  done, policy active) stay composed."
 *
 *  Merely mentioning a policy isn't one of them — "You're just one policy away!"
 *  is a promotional line — so "policy" only counts alongside a confirmation word. */
export const SENSITIVE_TOPIC = new RegExp(
  String.raw`\b(?:claims?|health|hospital|accident|payments?|paid|errors?|reject\w*|declin\w*|denied|fail\w*|unsuccessful|approved|cashless|refund\w*|wrong)\b` +
    String.raw`|\bpolicy\b[^.!?]*\b(?:active|activated|issued|renewed|confirmed|live|started)\b` +
    String.raw`|\b(?:active|activated|issued|renewed)\b[^.!?]*\bpolicy\b`,
  "i",
);

/** Narrower than the above: a renewal reminder in a push notification can carry
 *  an emoji ("expires tomorrow 🚗"); a claim, a hospital or a failed payment can't. */
const EMOJI_SENSITIVE =
  /\b(claims?|health|hospital|accident|emergency|payments?|errors?|reject\w*|declin\w*|denied|fail\w*|unsuccessful|cashless)\b/i;

/** Exclamation marks: "Use sparingly, and only for genuinely light, promotional
 *  moments. Never in claims, health, accidents, payments, errors, or rejections."
 *  So the topic decides, not just the kind of screen: "Welcome to ACKO!" is fine,
 *  "Your policy is active!" is not. */
export const checkExclamation: CheckFn = (text, contentType) => {
  const index = text.indexOf("!");
  if (index === -1) return [];
  const serious = SERIOUS_TYPES.includes(contentType) || SENSITIVE_TOPIC.test(text);
  const repeated = (text.match(/!/g) ?? []).length > 1;
  if (!serious && !repeated) return [];
  return [
    makeFinding({
      ruleId: "punctuation:exclamation",
      category: "punctuation",
      severity: serious ? "error" : "suggestion",
      message: serious
        ? "No exclamation marks in errors, payments, claims or health copy"
        : "One exclamation mark at most, and only for a light, promotional moment",
      guideRef: "Foundations > Styles and standards > Exclamation marks",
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
  // In plain running copy an emoji is fine unless the topic is a serious one.
  const open = ["generic", "body", "heading", "subtext"].includes(contentType);
  if (open && !EMOJI_SENSITIVE.test(text)) return [];
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = EMOJI.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "punctuation:emoji",
        category: "punctuation",
        severity: "warning",
        message: "Keep emojis out of in-product copy — they belong in low-risk channels only",
        guideRef: "Foundations > Styles and standards > Emojis",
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
  // "Verifying your details…" is loading copy wherever it's pasted.
  if (contentType === "generic" && loadingWording(text)) return [];
  const index = text.search(/\.{3}|…/);
  if (index === -1) return [];
  return [
    makeFinding({
      ruleId: "punctuation:ellipsis",
      category: "punctuation",
      severity: "suggestion",
      message: "Ellipses belong in loading states only, never to trail off",
      guideRef: "Foundations > Styles and standards > Ellipses",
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
        guideRef: "Foundations > Styles and standards > Casing",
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
    // "12d : 23h : 12m : 01s" — a countdown or ratio, where the colon is a separator
    // between two figures, not the end of a phrase.
    if (match[1] === ":" && /[\d][a-z]?$/i.test(text.slice(0, match.index)) && /^\s*\d/.test(text.slice(match.index + match[0].length))) continue;
    findings.push(
      makeFinding({
        ruleId: "punctuation:space-before",
        category: "punctuation",
        severity: "warning",
        message: `No space before "${match[1]}"`,
        guideRef: "Grammar — not a style-guide rule",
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

/** Short words that are never capitalised mid-sentence unless it's Title Case. */
const FUNCTION_WORDS = new Set([
  "to", "is", "are", "the", "of", "in", "on", "for", "and", "or", "a", "an", "your", "under", "with", "at", "by", "from", "it", "be",
]);

/** Buttons and headings are checked outright; other copy only when a capitalised
 *  function word gives Title Case away — "Hospital Cash Plan" could be a name. */
const CASING_STRICT = ["heading", "cta"];

/** Casing > Sentence case everywhere, title case for proper nouns only */
export const checkSentenceCase: CheckFn = (text, contentType) => {
  if (["error", "success", "empty", "loading", "helper", "alert"].includes(contentType)) return [];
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
  for (const name of findPolicyNames(text)) protectedRanges.push([name.start, name.end]);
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

  // Up to two capitalised words after the first read as a name — "Tata Sierra
  // Plus", "Maruti Swift" — so three or more is needed before it looks like Title
  // Case. A capitalised "To" or "Is" settles it either way.
  const giveaway = offenders.some((o) => FUNCTION_WORDS.has(o.word.replace(/[^A-Za-z]/g, "").toLowerCase()));
  if (!giveaway && (offenders.length < 3 || !CASING_STRICT.includes(contentType))) return [];
  const first = offenders[0];
  const last = offenders[offenders.length - 1];
  return [
    makeFinding({
      ruleId: "casing:sentence-case",
      category: "casing",
      severity: "warning",
      message: "Use sentence case — capitalise only the first letter and any proper nouns",
      guideRef: "Foundations > Styles and standards > Casing",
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

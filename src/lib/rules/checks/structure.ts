import type { CheckFn, Finding } from "../types";
import { countWords, makeFinding, splitSentences } from "../util";

/** CTAs > Six words max, two to three ideal */
export const checkCtaLength: CheckFn = (text, contentType) => {
  if (contentType !== "cta") return [];
  const words = countWords(text);
  if (words <= 6) return [];
  return [
    makeFinding({
      ruleId: "cta:length",
      category: "cta",
      severity: "warning",
      message: `${words} words — keep buttons to 6 at most, 2 to 3 is ideal`,
      guideRef: "Patterns and components > CTAs > Keep it short",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
      autoFixable: false,
    }),
  ];
};

/** CTAs > Consistent CTA verbs */
/** Buttons name an action, so they open on a verb. Any verb that fits the
 *  action is fine — "Track claim", "Pay now", "Raise a claim" are all good.
 *  What doesn't work is opening on a possessive or article, which describes a
 *  thing rather than an action, so only that is flagged. */
const NON_ACTION_OPENERS = new Set([
  "your", "my", "our", "the", "a", "an", "this", "that", "these", "those",
  "all", "more", "new", "other", "some", "any",
]);

export const checkCtaVerb: CheckFn = (text, contentType) => {
  if (contentType !== "cta") return [];
  const words = text.trim().split(/\s+/);
  const firstWord = words[0]?.toLowerCase().replace(/[^a-z]/g, "");
  if (!firstWord || !NON_ACTION_OPENERS.has(firstWord)) return [];

  return [
    makeFinding({
      ruleId: "cta:verb",
      category: "cta",
      severity: "suggestion",
      message: `Buttons open on a verb — "${words[0]}" names a thing, not an action`,
      guideRef: "Patterns and components > CTAs > Consistent verb conventions",
      start: 0,
      end: words[0].length,
      text: words[0],
      autoFixable: false,
    }),
  ];
};

/** Readability > If a sentence runs past 20 words, split it */
/**
 * Readability > Be concise.
 *
 * A short label carries the perfect tense badly: "Car has been stolen" says no
 * more than "Car stolen". Deliberately limited to short strings — the guide
 * itself uses "Your claim has been submitted" as good success copy, so this
 * must not fire on full sentences.
 */
const LABEL_WORD_LIMIT = 6;

/** A subject up front means a sentence, not a label: "Your policy has been renewed". */
const SENTENCE_OPENER = /^\s*(?:your|our|my|the|this|these|those|that|we|you|they|it|he|she|i)\b/i;

export const checkWordyTense: CheckFn = (text) => {
  if (countWords(text) > LABEL_WORD_LIMIT) return [];
  if (SENTENCE_OPENER.test(text)) return [];

  const match = /\b(has|have|had)\s+been\s+(\w+)/i.exec(text);
  if (!match) return [];

  // When ACKO performs the verb, the passive rule gives a proper active rewrite
  // ("We've paid your refund"). Dropping the auxiliary there would leave
  // "Your refund paid", which isn't English.
  if (ACKO_ACTIONS[match[2].toLowerCase()]) return [];

  const aux = `${match[1]} been`;
  const start = match.index;
  // "Car was stolen" rather than "Car stolen" — simple past is tighter than the
  // perfect tense without turning the label into a headline fragment.
  const simple = match[1].toLowerCase() === "have" ? "were" : "was";

  return [
    makeFinding({
      ruleId: "readability:wordy-tense",
      category: "readability",
      severity: "suggestion",
      message: `"${aux}" is wordy — "${simple}" says the same thing`,
      guideRef: "UX writing > UX writing principles > 3. Be concise",
      start,
      end: start + aux.length,
      text: aux,
      suggestion: simple,
      autoFixable: false,
    }),
  ];
};

/** Readability > If a sentence runs past 20 words, split it */
export const checkSentenceLength: CheckFn = (text) => {
  const findings: Finding[] = [];
  for (const sentence of splitSentences(text)) {
    const words = countWords(sentence.text);
    if (words <= 20) continue;
    findings.push(
      makeFinding({
        ruleId: "readability:sentence-length",
        category: "readability",
        severity: "warning",
        message: `${words} words in one sentence — split it, one idea per sentence`,
        guideRef: "Accessibility and inclusion > Readability > Use shorter sentences",
        start: sentence.start,
        end: sentence.start + sentence.text.length,
        text: sentence.text,
        autoFixable: false,
      }),
    );
  }
  return findings;
};

/** Things ACKO does to a claim or policy. Deliberately excludes states like
 *  "delayed" or "cancelled", where passive phrasing is correct and there's no
 *  actor to name — flagging those produces false positives on user-voice copy. */
const ACKO_ACTIONS: Record<string, string> = {
  settled: "settle",
  reviewed: "review",
  processed: "process",
  approved: "approve",
  updated: "update",
  refunded: "refund",
  credited: "credit",
  verified: "verify",
  notified: "notify",
  raised: "raise",
  issued: "issue",
  shared: "share",
  transferred: "transfer",
  completed: "complete",
  checked: "check",
  confirmed: "confirm",
  rejected: "reject",
  received: "receive",
  // irregular participles — the -ed pattern alone misses these
  paid: "pay",
  sent: "send",
  given: "give",
  written: "write",
  made: "make",
  shown: "show",
  rebuilt: "rebuild",
};

const AUXILIARIES = /\s+(will|shall|can|could|should|may|might|must|is|are|was|were|has|have|had)$/i;
const TRAILING_VAGUE = /\s+(shortly|soon|in a while|momentarily|asap)\s*[.!]?$/i;

function toIng(base: string): string {
  return base.endsWith("e") && !base.endsWith("ee") ? `${base.slice(0, -1)}ing` : `${base}ing`;
}

/** Rewriting passive to active only works on a plain statement. Questions and
 *  clause-led sentences ("How has my approval been sent…") have no subject
 *  sitting directly before the verb, and treating them as if they do produces
 *  nonsense, so they're left alone rather than mangled. */
const SUBJECT_WORD_LIMIT = 5;
const NOT_A_STATEMENT =
  /^(how|what|when|where|why|who|which|can|could|should|would|will|do|does|did|is|are|was|were|has|have|had)\b/i;

/**
 * Universal writing rules > Prefer active voice.
 *
 * Passive is only worth flagging where it does real damage: an action ACKO
 * hasn't finished, where hiding the actor leaves the user unsure anyone is
 * working on it. "Your claim will be settled" doesn't say who, or when.
 *
 * It is deliberately silent everywhere else, because passive is often the
 * better choice in insurance:
 *   - completed facts        "Your refund has been paid", "Your claim was approved"
 *   - no actor worth naming  "Your car was stolen", "Your flight was cancelled"
 *   - not blaming the user   "The form wasn't submitted" beats "You didn't submit it"
 *   - regulatory copy        "This policy is underwritten by ACKO General Insurance"
 */
const ACTOR_ALREADY_NAMED = /\b(we|we'll|we're|we've|our|us|acko)\b/i;

export const checkPassiveVoice: CheckFn = (text) => {
  if (text.includes("?") || NOT_A_STATEMENT.test(text.trim())) return [];
  // If the copy already says who is doing it, passive isn't hiding anything.
  if (ACTOR_ALREADY_NAMED.test(text)) return [];

  const findings: Finding[] = [];
  // Match any participle and let ACKO_ACTIONS decide — an "-ed" pattern misses
  // irregulars like "stolen", and the map is what guards against false positives.
  const regex =
    /\b(is|are|was|were|be|been|being)\s+(?!(?:is|are|was|were|be|been|being)\b)(\w+)\b/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const base = ACKO_ACTIONS[match[2].toLowerCase()];
    if (!base) continue;

    // Only unfinished work: "is being verified" or "will be settled".
    // "has been paid" and "was approved" are done, and passive reads fine.
    const auxiliary = match[1].toLowerCase();
    const progressive = auxiliary === "being";
    const future = auxiliary === "be" && /\b(will|shall)\s*$/i.test(text.slice(0, match.index));
    if (!progressive && !future) continue;
    // "will be credited … within 3–5 business days" says when. The complaint about
    // passive voice is that it hides who and when; a stated timeline answers one.
    if (future && /\b(?:within|in\s+\d|by\s+\w+|\d+\s*[–-]?\s*\d*\s*(?:business\s+|working\s+)?(?:days?|hours?|mins?|minutes?))\b/i.test(text)) continue;

    // trim first — the auxiliary sits before the match's leading space
    const before = text.slice(0, match.index).trim().replace(AUXILIARIES, "").trim();
    const subject = before.replace(/^[^A-Za-z0-9₹]+/, "");
    // A long run of words before the verb means we're inside a clause, not
    // looking at a simple subject, so the rewrite can't be trusted.
    if (!subject || countWords(subject) > SUBJECT_WORD_LIMIT) continue;

    const object = subject.charAt(0).toLowerCase() + subject.slice(1);
    const rest = text
      .slice(match.index + match[0].length)
      .replace(TRAILING_VAGUE, "")
      .trimEnd();

    const alternative = progressive
      ? `We're ${toIng(base)} ${object}${rest}`
      : `We'll ${base} ${object}${rest}`;

    findings.push(
      makeFinding({
        ruleId: "voice:passive",
        category: "voice",
        severity: "warning",
        message: `"${match[0]}" hides who's doing it and when`,
        guideRef: "Foundations > Grammar and style > Write in active voice",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        alternative,
        autoFixable: false,
      }),
    );
  }
  return findings;
};

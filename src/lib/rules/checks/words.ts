import nlp from "compromise";
import {
  BANNED_PHRASES,
  BLAME_PHRASES,
  BRITISH_SPELLING,
  INCLUSIVE_SWAPS,
  KNOWN_ABBREVIATIONS,
  NEEDS_EXPLAINING,
  SIMPLER_WORDS,
  SUPERLATIVES,
  THIRD_PERSON,
  type Flag,
  type Swap,
} from "../data";
import type { Category, CheckFn, ContentType, Finding, Severity } from "../types";
import { makeFinding, matchCase, phraseRegex } from "../util";

/** Is the word at this position acting as a verb? When the tagger can't tell, the
 *  answer is no — better to leave a word alone than to swap it wrongly. */
function isVerbAt(text: string, start: number): boolean {
  try {
    const sentences = nlp(text).json({ offset: true }) as unknown as {
      terms: { tags: string[]; offset: { start: number } }[];
    }[];
    for (const sentence of sentences) {
      const term = sentence.terms.find((candidate) => candidate.offset.start === start);
      if (term) return term.tags.includes("Verb");
    }
  } catch {
    // fall through
  }
  return false;
}

function runSwaps(
  text: string,
  swaps: Swap[],
  ruleId: string,
  category: Category,
  severity: Severity,
  guideRef: string,
): Finding[] {
  const findings: Finding[] = [];
  for (const swap of swaps) {
    const regex = phraseRegex(swap.find);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const after = text.slice(match.index + match[0].length);
      if (swap.unless?.test(after)) continue;
      if (swap.verbOnly && !isVerbAt(text, match.index)) continue;

      findings.push(
        makeFinding({
          ruleId: `${ruleId}:${swap.find}`,
          category,
          severity,
          message: `${swap.note}: use "${swap.replace}" instead of "${match[0]}"`,
          guideRef,
          start: match.index,
          end: match.index + match[0].length,
          text: match[0],
          suggestion: matchCase(match[0], swap.replace),
          autoFixable: true,
        }),
      );
    }
  }
  return findings;
}

function runFlags(
  text: string,
  flags: Flag[],
  ruleId: string,
  category: Category,
  severity: Severity,
  guideRef: string,
): Finding[] {
  const findings: Finding[] = [];
  for (const flag of flags) {
    const regex = phraseRegex(flag.find);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      findings.push(
        makeFinding({
          ruleId: `${ruleId}:${flag.find}`,
          category,
          severity: flag.severity ?? severity,
          message: flag.message,
          guideRef,
          start: match.index,
          end: match.index + match[0].length,
          text: match[0],
          suggestion: flag.suggestion,
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
}

export const checkSimplerWords: CheckFn = (text) =>
  runSwaps(text, SIMPLER_WORDS, "simpler-word", "word-choice", "suggestion", "Accessibility and inclusion > Readability > Choose the shorter, simpler word");

export const checkBritishSpelling: CheckFn = (text) =>
  runSwaps(text, BRITISH_SPELLING, "british-spelling", "word-choice", "warning", "Foundations > Grammar and style > Use British English spelling");

export const checkInclusiveLanguage: CheckFn = (text) =>
  runSwaps(text, INCLUSIVE_SWAPS, "inclusive", "inclusive", "warning", "Accessibility and inclusion > Inclusive language");

export const checkBannedPhrases: CheckFn = (text) =>
  runFlags(text, BANNED_PHRASES, "banned-phrase", "word-choice", "error", "Foundations > Universal writing rules > We never");

/** Inherently claims about someone, whatever the sentence around them says. */
const ALWAYS_A_CLAIM = new Set(["most trusted", "most comprehensive", "number 1"]);

/** "We are the best", "Our fastest claims": the sentence is about ACKO. */
const CLAIM_SUBJECT = /\b(?:we|we['’]re|we['’]ve|our|us|acko)\b/i;

/** "India's most trusted" — a national ranking is a claim even without "we". */
const NATIONAL_RANKING = /\b(?:india['’]?s|the\s+country['’]?s|the\s+world['’]?s)\s*(?:the\s+)?$/i;

/** Nouns that turn a superlative into a statement about what ACKO delivers:
 *  "the fastest claims", "the best car insurance". Deliberately leaves out words
 *  like deals, discounts, prices, plans and options, where "best" or "unbeatable"
 *  is ordinary marketing speak rather than a claim about ACKO. */
const CLAIM_NOUNS = new Set([
  "insurer", "insurers", "insurance", "company", "provider", "claim", "claims",
  "settlement", "settlements", "service", "support", "network", "hospital", "hospitals",
  "garage", "garages", "coverage",
]);

/** How far after the superlative the noun can sit: "the best car insurance" is
 *  about ACKO; "unbeatable discounts on insurance plans" is about discounts. */
const NOUN_REACH = 2;

const SENTENCE_END = [".", "!", "?", "\n"];

function sentenceAround(text: string, start: number, end: number): string {
  const left = Math.max(
    ...SENTENCE_END.map((mark) => (start === 0 ? -1 : text.lastIndexOf(mark, start - 1))),
  );
  const rights = SENTENCE_END.map((mark) => text.indexOf(mark, end)).filter((index) => index >= 0);
  return text.slice(left + 1, rights.length > 0 ? Math.min(...rights) : text.length);
}

function isClaimAboutAcko(text: string, flag: string, start: number, end: number): boolean {
  if (ALWAYS_A_CLAIM.has(flag)) return true;
  if (CLAIM_SUBJECT.test(sentenceAround(text, start, end))) return true;
  if (NATIONAL_RANKING.test(text.slice(0, start))) return true;

  const next = text.slice(end).toLowerCase().match(/[a-z']+/g)?.slice(0, NOUN_REACH) ?? [];
  return next.some((word) => CLAIM_NOUNS.has(word));
}

/**
 * Compliance > Words to avoid superlatives.
 *
 * The guide's examples are all claims about ACKO — "We are the best", "most
 * trusted", "fastest". "Find the best deals" and "unbeatable discounts" are a
 * different thing: ordinary marketing speak, with no claim anyone would have to
 * prove. So a claim about ACKO is a must-fix and vague superlatives are left alone.
 */
export const checkSuperlatives: CheckFn = (text) => {
  const findings: Finding[] = [];

  for (const flag of SUPERLATIVES) {
    const regex = phraseRegex(flag.find);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      // "Unbeatable discounts", "find the best deals": marketing speak, nothing to
      // prove, so nothing to flag. Only a claim about ACKO is a compliance risk.
      if (!isClaimAboutAcko(text, flag.find, start, end)) continue;

      findings.push(
        makeFinding({
          ruleId: `superlative:${flag.find}`,
          category: "compliance",
          severity: "error",
          message: flag.message,
          guideRef: "Foundations > Words and phrases > Compliance: words to avoid",
          start,
          end,
          text: match[0],
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
};

export const checkThirdPerson: CheckFn = (text) =>
  runFlags(text, THIRD_PERSON, "third-person", "voice", "warning", "Foundations > Grammar and style > Write directly to the user");

export const checkBlameLanguage: CheckFn = (text) =>
  runFlags(text, BLAME_PHRASES, "blame", "voice", "error", "Foundations > Universal writing rules > We never");

/** Where there's room to explain a term: running copy and explainer pages. A
 *  button, search suggestion, heading, alert or helper line has no space for a
 *  definition, so asking for one there only gets in the way. */
const ROOM_TO_EXPLAIN: ContentType[] = ["generic", "body"];

/** Flags jargon used without a plain-English explanation anywhere in the same copy. */
/** Words too common to show a definition is present. */
const FILLER = new Set(["the", "that", "this", "with", "from", "your", "you", "are", "often", "like", "before", "after", "when", "what", "have", "will", "they", "them", "into", "rest"]);

/** The content words of a definition, as 4-letter stems — enough to recognise
 *  "pay" / "pays" / "paying" without a stemmer. */
function stems(value: string): Set<string> {
  const words = value.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return new Set(words.filter((word) => !FILLER.has(word)).map((word) => word.slice(0, 4)));
}

/** A term counts as explained when the copy already uses enough of its
 *  definition's words: "you'll need to pay ₹2,000 because your policy has a
 *  deductible. We'll cover the remaining approved amount" explains deductible
 *  without ever saying "deductible is". */
function explainedInContext(text: string, term: string, plain: string): boolean {
  const defined = stems(plain);
  const present = stems(text.toLowerCase().replace(term.toLowerCase(), " "));
  let shared = 0;
  for (const stem of defined) if (present.has(stem)) shared += 1;
  return shared >= 2;
}

/** Too short to carry an explanation: a label or a heading has no room for one. */
const MIN_WORDS_TO_EXPLAIN = 6;

export const checkTerminology: CheckFn = (text, contentType) => {
  if (!ROOM_TO_EXPLAIN.includes(contentType)) return [];
  if (text.trim().split(/\s+/).length < MIN_WORDS_TO_EXPLAIN) return [];
  const findings: Finding[] = [];
  const lower = text.toLowerCase();
  for (const [term, plain] of Object.entries(NEEDS_EXPLAINING)) {
    if (KNOWN_ABBREVIATIONS.includes(term.toUpperCase())) continue;
    const regex = phraseRegex(term);
    const match = regex.exec(text);
    if (!match) continue;
    // Treat an inline definition or an expanded-then-abbreviated form as explained.
    const explained =
      lower.includes(`${term.toLowerCase()} is`) ||
      lower.includes(`${term.toLowerCase()} means`) ||
      lower.includes(`(${term.toLowerCase()})`) ||
      // the definition is already sitting next to it, e.g. one we inserted
      new RegExp(`${term.toLowerCase().replace(/[-\s]/g, "[-\\s]")}\\s*\\(`).test(lower) ||
      lower.includes(plain.toLowerCase());
    if (explained || explainedInContext(text, term, plain)) continue;
    findings.push(
      makeFinding({
        ruleId: `terminology:${term}`,
        category: "terminology",
        severity: "suggestion",
        message: `Explain "${match[0]}" the first time you use it — the guide defines it as "${plain.charAt(0).toLowerCase()}${plain.slice(1)}"`,
        guideRef: "Foundations > Words and phrases > Insurance terms that need explanation",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        autoFixable: false,
      }),
    );
  }
  return findings;
};

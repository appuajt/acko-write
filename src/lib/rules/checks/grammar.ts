import nlp from "compromise";
import type { CheckFn, Finding } from "../types";
import { makeFinding, matchCase } from "../util";

const GUIDE_REF = "Grammar — not a style-guide rule";

/* ── Article and plural agreement ───────────────────────────────────────── */

interface Term {
  text: string;
  normal: string;
  tags: string[];
  offset: { start: number; length: number };
}

const SINGULAR_DETERMINERS = new Set(["a", "an", "each", "every", "this"]);

/** "A good many claims" and "a number of claims" are correct, so a quantity
 *  word between the article and the noun means this isn't an error. */
const QUANTITY_WORDS = new Set([
  "many", "few", "several", "couple", "dozen", "hundred", "thousand", "lakh",
  "crore", "million", "billion", "lot", "number", "great", "good", "fair",
]);

/**
 * "for a timely reminders" — a singular article in front of a plural noun.
 *
 * This leans on a part-of-speech tagger, which is why it's cautious: a plural
 * followed by another noun is a compound ("a claims question"), a quantity
 * ("a few reminders") isn't a determiner at all, and a word the tagger reads as
 * a verb ("a customer needs help") is left alone.
 */
export const checkAgreement: CheckFn = (text) => {
  const findings: Finding[] = [];

  let sentences: { terms: Term[] }[];
  try {
    sentences = nlp(text).json({ offset: true }) as unknown as { terms: Term[] }[];
  } catch {
    return findings;
  }

  for (const { terms } of sentences) {
    for (let i = 0; i < terms.length; i += 1) {
      const determiner = terms[i];
      if (!determiner.tags.includes("Determiner")) continue;
      if (!SINGULAR_DETERMINERS.has(determiner.normal)) continue;

      let j = i + 1;
      const between: Term[] = [];
      while (j < terms.length && terms[j].tags.includes("Adjective") && !terms[j].tags.includes("Noun")) {
        between.push(terms[j]);
        j += 1;
      }

      const head = terms[j];
      if (!head || !head.tags.includes("Noun") || !head.tags.includes("Plural")) continue;
      if (head.tags.includes("Verb")) continue;
      if (between.some((term) => QUANTITY_WORDS.has(term.normal))) continue;
      if (terms[j + 1]?.tags.includes("Noun")) continue;

      const start = determiner.offset.start;
      const end = head.offset.start + head.offset.length;

      // Dropping the article keeps the plural meaning, and the plural is usually
      // what the rest of the sentence ("…reminders that help you") is built on.
      // For each/every/this it's unclear whether to singularise or pluralise,
      // so no rewrite is offered there.
      const canDrop = determiner.normal === "a" || determiner.normal === "an";
      let alternative: string | undefined;
      if (canDrop) {
        const rest = text.slice(determiner.offset.start + determiner.offset.length).replace(/^\s+/, "");
        const lead = text.slice(0, start);
        alternative = lead + (start === 0 ? rest.charAt(0).toUpperCase() + rest.slice(1) : rest);
      }

      findings.push(
        makeFinding({
          ruleId: "grammar:article-plural",
          category: "grammar",
          severity: "warning",
          message: `"${determiner.text}" is singular but "${head.text}" is plural`,
          guideRef: GUIDE_REF,
          start,
          end,
          text: text.slice(start, end),
          alternative,
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
};

/* ── Subject and verb ───────────────────────────────────────────────────── */

/** Copy that is a fragment by design: a button, a link or a heading isn't a
 *  sentence, so "We receives" is only worth flagging in running copy. */
const FRAGMENT_TYPES = new Set(["cta", "link", "heading", "loading"]);

const SUBJECTS = new Set(["i", "we", "you", "they"]);

/** The wrong form of be/have/do after each subject, and what it should be. */
const WRONG_AUX: Record<string, Record<string, string>> = {
  we: { is: "are", was: "were", has: "have", does: "do" },
  you: { is: "are", was: "were", has: "have", does: "do" },
  they: { is: "are", was: "were", has: "have", does: "do" },
  i: { is: "am", are: "am", has: "have", does: "do" },
};

/**
 * "We receives it", "They has a policy". Only a plain pronoun at the start of a
 * sentence, followed straight away by a verb the tagger is sure about. A noun
 * subject ("Our team need…") is left alone — that's where the tagger guesses.
 */
export const checkSubjectVerb: CheckFn = (text, contentType) => {
  const findings: Finding[] = [];
  if (FRAGMENT_TYPES.has(contentType)) return findings;

  let sentences: { terms: Term[] }[];
  try {
    sentences = nlp(text).json({ offset: true }) as unknown as { terms: Term[] }[];
  } catch {
    return findings;
  }

  for (const { terms } of sentences) {
    if (terms.length < 3) continue;
    const [subject, verb] = terms;
    if (!SUBJECTS.has(subject.normal) || !verb.tags.includes("Verb") || verb.tags.includes("Noun")) continue;

    let fix = WRONG_AUX[subject.normal]?.[verb.normal];
    if (!fix && /[^s]s$/.test(verb.normal) && !["is", "was", "has", "does"].includes(verb.normal)) {
      // A verb in its "-s" form after I/we/you/they: go back to the base form.
      const base = nlp(verb.normal).verbs().toInfinitive().text().trim();
      if (base && base !== verb.normal) fix = base;
    }
    if (!fix) continue;

    findings.push(
      makeFinding({
        ruleId: "grammar:subject-verb",
        category: "grammar",
        severity: "error",
        message: `"${subject.text} ${verb.text}" doesn't agree — use "${subject.text} ${fix}"`,
        guideRef: GUIDE_REF,
        start: verb.offset.start,
        end: verb.offset.start + verb.offset.length,
        text: verb.text,
        suggestion: matchCase(verb.text, fix),
        autoFixable: false,
      }),
    );
  }
  return findings;
};

/* ── a / an ─────────────────────────────────────────────────────────────── */

/** Starts with a vowel letter but a consonant sound: "a user", "a one-time". */
const CONSONANT_SOUND = /^(uni(?![nm])|use|usu|uti|ubi|eu|ewe|one|once|ur[aeo]|ut[eo])/i;
/** Starts with a consonant letter but a vowel sound: "an hour", "an honest". */
const VOWEL_SOUND = /^(hour|honest|honou?r|heir)/i;
/** Letters whose spoken name starts with a vowel sound: "an SMS", "an NCB". */
const VOWEL_LETTER_NAMES = new Set("AEFHILMNORSX".split(""));

function wantsAn(word: string): boolean | null {
  if (/^[A-Z]{2,6}$/.test(word)) return VOWEL_LETTER_NAMES.has(word[0]);
  if (/^8/.test(word) || /^(11|18)(\D|$)/.test(word)) return true;
  if (/^\d/.test(word)) return false;
  if (!/^[a-z]/i.test(word)) return null;
  if (/^[xX]/.test(word)) return null;
  if (/^[aeiou]/i.test(word)) return !CONSONANT_SOUND.test(word);
  if (VOWEL_SOUND.test(word)) return true;
  return false;
}

export const checkIndefiniteArticle: CheckFn = (text) => {
  const findings: Finding[] = [];
  const pattern = /\b(a|an)\s+([A-Za-z0-9][\w'’-]*)/gi;
  let hit: RegExpExecArray | null;

  while ((hit = pattern.exec(text)) !== null) {
    const article = hit[1];
    const next = hit[2];
    const expectAn = wantsAn(next);
    if (expectAn === null) continue;

    const isAn = article.toLowerCase() === "an";
    if (isAn === expectAn) continue;

    const fixed = expectAn ? "an" : "a";
    findings.push(
      makeFinding({
        ruleId: "grammar:a-an",
        category: "grammar",
        severity: "warning",
        message: `Use "${fixed}" before "${next}"`,
        guideRef: GUIDE_REF,
        start: hit.index,
        end: hit.index + article.length,
        text: article,
        suggestion: matchCase(article, fixed),
        autoFixable: false,
      }),
    );
  }
  return findings;
};

/* ── Repeated words ─────────────────────────────────────────────────────── */

/** Doubles that are real English: "had had", "that that". */
const VALID_DOUBLES = new Set(["had", "that"]);

export const checkRepeatedWords: CheckFn = (text) => {
  const findings: Finding[] = [];
  const pattern = /\b([A-Za-z']{2,})([ \t]+)\1\b/gi;
  let hit: RegExpExecArray | null;

  while ((hit = pattern.exec(text)) !== null) {
    if (VALID_DOUBLES.has(hit[1].toLowerCase())) continue;
    const start = hit.index + hit[1].length;
    findings.push(
      makeFinding({
        ruleId: "grammar:repeated-word",
        category: "grammar",
        severity: "error",
        message: `"${hit[1]}" is repeated`,
        guideRef: GUIDE_REF,
        start,
        end: hit.index + hit[0].length,
        text: text.slice(start, hit.index + hit[0].length),
        suggestion: "",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/* ── "should of" ────────────────────────────────────────────────────────── */

export const checkModalOf: CheckFn = (text) => {
  const findings: Finding[] = [];
  const pattern = /\b(should|would|could|must|might)\s+(of)\b/gi;
  let hit: RegExpExecArray | null;

  while ((hit = pattern.exec(text)) !== null) {
    const start = hit.index + hit[0].length - hit[2].length;
    findings.push(
      makeFinding({
        ruleId: "grammar:modal-of",
        category: "grammar",
        severity: "error",
        message: `"${hit[1]} of" should be "${hit[1]} have"`,
        guideRef: GUIDE_REF,
        start,
        end: start + hit[2].length,
        text: hit[2],
        suggestion: "have",
        autoFixable: true,
      }),
    );
  }
  return findings;
};

/* ── Permission prompts: "Allow the notifications" ──────────────────────── */

const PERMISSION_VERBS = new Set(["allow", "enable", "disable"]);

/**
 * "Allow the notifications for…" points at a particular set of notifications,
 * but a permission prompt means them in general — "Allow notifications".
 *
 * Deliberately limited to permission verbs. "Review the documents" is fine,
 * because there the documents are specific; it's only where the sentence asks
 * for access to a whole category that "the" is wrong.
 */
export const checkPermissionArticle: CheckFn = (text) => {
  const findings: Finding[] = [];

  let sentences: { terms: Term[] }[];
  try {
    sentences = nlp(text).json({ offset: true }) as unknown as { terms: Term[] }[];
  } catch {
    return findings;
  }

  for (const { terms } of sentences) {
    for (let i = 0; i + 2 < terms.length; i += 1) {
      const [verb, article, noun] = [terms[i], terms[i + 1], terms[i + 2]];
      if (!PERMISSION_VERBS.has(verb.normal) || !verb.tags.includes("Verb")) continue;
      if (article.normal !== "the" || !noun.tags.includes("Plural") || !noun.tags.includes("Noun")) continue;
      if (terms[i + 3]?.tags.includes("Noun")) continue; // a compound, not the head

      const start = article.offset.start;
      findings.push(
        makeFinding({
          ruleId: "grammar:permission-article",
          category: "word-choice",
          severity: "suggestion",
          message: `"${verb.text} ${noun.text}" reads cleaner without "the"`,
          guideRef: "UX writing > UX writing principles > 3. Be concise",
          start,
          end: start + article.offset.length + 1,
          text: text.slice(start, start + article.offset.length + 1),
          suggestion: "",
          autoFixable: false,
        }),
      );
    }
  }
  return findings;
};

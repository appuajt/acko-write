import nlp from "compromise";
import type { Category, CheckFn, Finding, Severity } from "../types";
import { makeFinding, matchCase } from "../util";
import { findPolicyNames } from "../policyNames";

/**
 * The guide's precise standards: how money, times, dates and ranges are written,
 * and the small voice rules (contractions, "we", "please", "sorry … but").
 * Every rule names the exact place on the site, and every rewrite is built from
 * the designer's own characters — nothing is invented.
 */

const STANDARDS = "Foundations > Styles and standards > ";
const GRAMMAR_STYLE = "Foundations > Grammar and style > ";
const CTAS = "Patterns and components > CTAs > ";

interface Hit {
  ruleId: string;
  category: Category;
  severity: Severity;
  message: string;
  guideRef: string;
  start: number;
  end: number;
  suggestion?: string;
  autoFixable?: boolean;
}

function finding(text: string, hit: Hit): Finding {
  return makeFinding({
    ruleId: hit.ruleId,
    category: hit.category,
    severity: hit.severity,
    message: hit.message,
    guideRef: hit.guideRef,
    start: hit.start,
    end: hit.end,
    text: text.slice(hit.start, hit.end),
    suggestion: hit.suggestion,
    autoFixable: hit.autoFixable ?? false,
  });
}

/* ── Currency: ₹, lakh and crore ─────────────────────────────────────────── */

export const checkCurrencyForms: CheckFn = (text) => {
  const out: Finding[] = [];
  const add = (hit: Hit) => out.push(finding(text, hit));

  // "Rs. 2,000", "INR 2,000" → "₹2,000"
  for (const m of text.matchAll(/\b(?:Rs\.?|INR)\s?(\d[\d,]*(?:\.\d+)?)/g)) {
    add({
      ruleId: "currency:symbol", category: "format", severity: "warning",
      message: `Use ₹ with no space — "₹${m[1]}", not "${m[0]}"`,
      guideRef: STANDARDS + "Currency",
      start: m.index!, end: m.index! + m[0].length, suggestion: `₹${m[1]}`, autoFixable: true,
    });
  }

  // "₹5 million" — Indian formats are lakh and crore. No conversion is offered:
  // 5 million is 50 lakh, and doing that sum silently is how errors get in.
  for (const m of text.matchAll(/₹\s?\d[\d,.]*\s*(million|billion)\b/gi)) {
    add({
      ruleId: "currency:million", category: "format", severity: "warning",
      message: `Use lakh or crore for large amounts, not "${m[1]}"`,
      guideRef: STANDARDS + "Currency",
      start: m.index!, end: m.index! + m[0].length,
    });
  }

  // "₹5 Lakh", "₹1 Crore" → lowercase when spelled out
  for (const m of text.matchAll(/(\d[\d,.]*\s*)(Lakh|Crore|LAKH|CRORE)(s?)\b/g)) {
    const at = m.index! + m[1].length;
    add({
      ruleId: "currency:lakh-case", category: "casing", severity: "warning",
      message: `"${m[2]}" is lowercase when spelled out`,
      guideRef: STANDARDS + "Lakh and crore",
      start: at, end: at + m[2].length, suggestion: m[2].toLowerCase(), autoFixable: true,
    });
  }

  // "₹5l", "₹1cr" → "₹5L", "₹1Cr": lowercase l reads as 1, lowercase cr as "credit"
  for (const m of text.matchAll(/(₹?\d[\d,.]*)(l|cr)\b/g)) {
    const fixed = m[2] === "l" ? "L" : "Cr";
    add({
      ruleId: "currency:abbreviation", category: "format", severity: "warning",
      message: `Write "${fixed}", not "${m[2]}" — lowercase ${m[2] === "l" ? "l reads as the number 1" : 'cr reads as "credit"'}`,
      guideRef: STANDARDS + "Lakh and crore",
      start: m.index! + m[1].length, end: m.index! + m[0].length, suggestion: fixed, autoFixable: true,
    });
  }
  return out;
};

/* ── Time ────────────────────────────────────────────────────────────────── */

const TIME = String.raw`(\d{1,2})(?::(\d{2}))?\s?([ap])\.?m\.?`;
const TIME_RANGE = new RegExp(String.raw`\b${TIME}\s*(?:–|-|to)\s*${TIME.replace(/\(/g, "(")}\b`, "gi");
const TIME_ONE = new RegExp(String.raw`\b${TIME}\b`, "gi");

const meridiem = (letter: string) => `${letter.toUpperCase()}M`;

/** "9:00 AM", and "9 AM to 7 PM" for a range with no minutes on either side. */
export const checkTimeFormat: CheckFn = (text) => {
  const out: Finding[] = [];
  const covered: [number, number][] = [];

  for (const m of text.matchAll(TIME_RANGE)) {
    const [whole, h1, m1, a1, h2, m2, a2] = m;
    const bare = !m1 && !m2;
    const clock = (h: string, mm: string | undefined, a: string) =>
      `${h}${bare ? "" : `:${mm ?? "00"}`} ${meridiem(a)}`;
    const fixed = `${clock(h1, m1, a1)} to ${clock(h2, m2, a2)}`;
    covered.push([m.index!, m.index! + whole.length]);
    if (fixed === whole) continue;
    out.push(finding(text, {
      ruleId: "time:range", category: "format", severity: "warning",
      message: `Write clock ranges as "${fixed}" — AM/PM in caps with a space, and "to" between the times`,
      guideRef: STANDARDS + "Time",
      start: m.index!, end: m.index! + whole.length, suggestion: fixed, autoFixable: true,
    }));
  }

  for (const m of text.matchAll(TIME_ONE)) {
    const at = m.index!;
    if (covered.some(([from, to]) => at >= from && at < to)) continue;
    const [whole, h, mm, a] = m;
    const fixed = `${h}:${mm ?? "00"} ${meridiem(a)}`;
    if (fixed === whole) continue;
    out.push(finding(text, {
      ruleId: "time:format", category: "format", severity: "warning",
      message: `Write times as "${fixed}" — include minutes, AM/PM in caps, with a space`,
      guideRef: STANDARDS + "Time",
      start: at, end: at + whole.length, suggestion: fixed, autoFixable: true,
    }));
  }
  return out;
};

/* ── Dates ───────────────────────────────────────────────────────────────── */

const MONTHS = [
  ["January", "Jan"], ["February", "Feb"], ["March", "Mar"], ["April", "Apr"], ["May", "May"], ["June", "Jun"],
  ["July", "Jul"], ["August", "Aug"], ["September", "Sep"], ["October", "Oct"], ["November", "Nov"], ["December", "Dec"],
];
const MONTH_NAMES = MONTHS.flatMap(([full, short]) => (full === short ? [full] : [full, short, ...(short === "Sep" ? ["Sept"] : [])]));
const MONTH_RE = `(${MONTH_NAMES.join("|")})`;
const shortMonth = (word: string) => MONTHS.find(([full, short]) => [full, short, "Sept"].includes(word))?.[1] ?? word;

/** "24 Jun 2026": day first, abbreviated month, no comma. */
export const checkDateForm: CheckFn = (text) => {
  const out: Finding[] = [];

  // "June 24", "June 24, 2026" → "24 Jun", "24 Jun 2026"
  for (const m of text.matchAll(new RegExp(String.raw`\b${MONTH_RE}\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b`, "g"))) {
    const fixed = `${m[2]} ${shortMonth(m[1])}${m[3] ? ` ${m[3]}` : ""}`;
    out.push(finding(text, {
      ruleId: "dates:order", category: "format", severity: "error",
      message: `Write dates day first with a short month — "${fixed}"`,
      guideRef: STANDARDS + "Dates",
      start: m.index!, end: m.index! + m[0].length, suggestion: fixed, autoFixable: true,
    }));
  }

  // "24 June 2026" → "24 Jun 2026". May is already short.
  for (const m of text.matchAll(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTHS.filter(([f, s]) => f !== s).map(([f]) => f).join("|")})\b`, "g"))) {
    const at = m.index! + m[0].length - m[2].length;
    out.push(finding(text, {
      ruleId: "dates:short-month", category: "format", severity: "suggestion",
      message: `Abbreviate the month — "${shortMonth(m[2])}" — unless clarity needs it in full`,
      guideRef: STANDARDS + "Dates",
      start: at, end: at + m[2].length, suggestion: shortMonth(m[2]), autoFixable: true,
    }));
  }
  return out;
};

/* ── Ranges and dashes ───────────────────────────────────────────────────── */

const RANGE_UNIT = "(?:business days|working days|days|hours|minutes|mins|weeks|months|years|lakh|crore)";

export const checkRanges: CheckFn = (text) => {
  const out: Finding[] = [];

  // "₹5-10 lakh" → "₹5–10 lakh". Skips anything with a third group (24-06-2026,
  // phone numbers) and anything stuck to letters (policy IDs).
  for (const m of text.matchAll(/(?<![\w–-])(₹?\d[\d,.]*)-(\d[\d,.]*)(?![\w–-]|\.\d)/g)) {
    out.push(finding(text, {
      ruleId: "ranges:dash", category: "punctuation", severity: "warning",
      message: "Use an en dash (–), not a hyphen, for a range of numbers",
      guideRef: STANDARDS + "Ranges and dashes",
      start: m.index!, end: m.index! + m[0].length, suggestion: `${m[1]}–${m[2]}`, autoFixable: true,
    }));
  }

  // "3 to 5 business days" → "3–5 business days"
  for (const m of text.matchAll(new RegExp(String.raw`\b(\d+)\s+to\s+(\d+)(?=\s+${RANGE_UNIT}\b)`, "gi"))) {
    out.push(finding(text, {
      ruleId: "ranges:to", category: "punctuation", severity: "suggestion",
      message: `Write number ranges with an en dash — "${m[1]}–${m[2]}"`,
      guideRef: STANDARDS + "Ranges and dashes",
      start: m.index!, end: m.index! + m[0].length, suggestion: `${m[1]}–${m[2]}`, autoFixable: true,
    }));
  }

  // Hyphen only joins compound words — and some compounds lose theirs.
  for (const [broken, fixed] of [["co pay", "co-pay"], ["pre existing", "pre-existing"]]) {
    for (const m of text.matchAll(new RegExp(String.raw`\b${broken}\b`, "gi"))) {
      out.push(finding(text, {
        ruleId: "ranges:compound", category: "punctuation", severity: "warning",
        message: `"${fixed}" takes a hyphen`,
        guideRef: STANDARDS + "Ranges and dashes",
        start: m.index!, end: m.index! + m[0].length, suggestion: matchCase(m[0], fixed), autoFixable: true,
      }));
    }
  }
  return out;
};

/* ── Ampersands and brackets ─────────────────────────────────────────────── */

const KNOWN_AMPERSANDS = /\b(?:T&Cs?|Q&A|R&D|P&L|AT&T|M&A|B&B)\b/;

export const checkAmpersand: CheckFn = (text, contentType) => {
  if (contentType === "cta") return [];
  const out: Finding[] = [];
  for (const m of text.matchAll(/(?<=\S)\s&\s(?=\S)/g)) {
    const around = text.slice(Math.max(0, m.index! - 6), m.index! + 9);
    if (KNOWN_AMPERSANDS.test(around)) continue;
    out.push(finding(text, {
      ruleId: "ampersand", category: "punctuation", severity: "suggestion",
      message: `Write "and" instead of "&" unless space is extremely tight or "&" is part of an official name`,
      guideRef: STANDARDS + "Ampersands",
      start: m.index!, end: m.index! + m[0].length, suggestion: " and ", autoFixable: false,
    }));
  }
  return out;
};

/** What a bracket is allowed to hold: an abbreviation, a figure, or a plain tag. */
const ALLOWED_BRACKET =
  /^(?:[A-Z][A-Z0-9&.\s-]{1,9}|optional|required|beta|new|(?:incl|excl)\w*\.?.*|inclusive.*|per .*|up to .*|[^)]*[\d₹%][^)]*)$/;

export const checkBrackets: CheckFn = (text) => {
  const out: Finding[] = [];
  for (const m of text.matchAll(/\(([^()]{2,60})\)/g)) {
    const inner = m[1].trim();
    if (ALLOWED_BRACKET.test(inner)) continue;
    // "(push notification)" and the like are notes about the example, not copy.
    out.push(finding(text, {
      ruleId: "brackets", category: "punctuation", severity: "suggestion",
      message: "Brackets are only for clarifying an abbreviation or adding essential data — say it in the sentence instead",
      guideRef: STANDARDS + "Brackets",
      start: m.index!, end: m.index! + m[0].length,
    }));
  }
  return out;
};

/* ── Voice ───────────────────────────────────────────────────────────────── */

const CONTRACTIONS: [string, string][] = [
  ["do not", "don't"], ["does not", "doesn't"], ["did not", "didn't"], ["is not", "isn't"], ["are not", "aren't"],
  ["was not", "wasn't"], ["were not", "weren't"], ["have not", "haven't"], ["has not", "hasn't"],
  ["will not", "won't"], ["would not", "wouldn't"], ["could not", "couldn't"], ["should not", "shouldn't"],
  ["cannot", "can't"], ["can not", "can't"],
  ["we will", "we'll"], ["you will", "you'll"], ["we are", "we're"], ["you are", "you're"],
  ["we have", "we've"], ["you have", "you've"], ["it is", "it's"], ["that is", "that's"],
  ["they are", "they're"], ["they will", "they'll"], ["we would", "we'd"], ["you would", "you'd"],
];
// Always followed by another word: "what it is" and "that is why" can't contract.
const CONTRACTION_RE = new RegExp(String.raw`\b(${CONTRACTIONS.map(([a]) => a.replace(" ", String.raw`\s+`)).join("|")})\b(?=\s+\S)`, "gi");
/** "have" is only an auxiliary — and so only contracts — before a past participle:
 *  "you've submitted", but not "Do you have ₹20 lakh" or "we have a plan". */
const PARTICIPLE = /^(?:been|got|had|made|done|paid|sent|seen|taken|given|gone|found|\w+(?:ed|en))\b/i;
const AUX_BEFORE = /\b(?:do|does|did|will|would|can|could|should|must)\s+(?:you|we|they)\s*$/i;
const FORMAL_COPY = /\b(terms|conditions|policy wording|irdai|regulat\w*|legal|disclosure)\b/i;

/** "Contractions make writing sound human. Avoid them only in legal, regulatory,
 *  or formal disclosure copy." */
export const checkContractions: CheckFn = (text, contentType) => {
  if (contentType === "helper" || FORMAL_COPY.test(text)) return [];
  const out: Finding[] = [];
  for (const m of text.matchAll(CONTRACTION_RE)) {
    const key = m[1].toLowerCase().replace(/\s+/g, " ");
    const short = CONTRACTIONS.find(([long]) => long === key)?.[1];
    if (!short) continue;
    if (/ have$/.test(key) && (!PARTICIPLE.test(text.slice(m.index! + m[0].length).trimStart()) || AUX_BEFORE.test(text.slice(0, m.index! + m[0].length)))) continue;
    out.push(finding(text, {
      ruleId: `contraction:${key}`, category: "voice", severity: "suggestion",
      message: `Use the contraction "${short}" — it sounds more human`,
      guideRef: GRAMMAR_STYLE + "Use contractions",
      start: m.index!, end: m.index! + m[0].length, suggestion: matchCase(m[0], short), autoFixable: false,
    }));
  }
  return out;
};

/** ACKO always writes "ACKO", and calls itself "we" next to "you". */
export const checkAckoVoice: CheckFn = (text) => {
  const out: Finding[] = [];

  for (const m of text.matchAll(/(?<![\w@./-])(Acko|acko)(?![\w@/-]|\.\w)/g)) {
    out.push(finding(text, {
      ruleId: "acko:caps", category: "casing", severity: "warning",
      message: `ACKO is always written in capitals`,
      guideRef: CTAS + "Sentence case, always",
      start: m.index!, end: m.index! + m[0].length, suggestion: "ACKO", autoFixable: true,
    }));
  }

  // "ACKO will update you…" — the company is "we" in the same breath as "you".
  const addresses = /\byou(?:r|'ll|'re|'ve)?\b/i.test(text);
  if (addresses) {
    for (const m of text.matchAll(/\bACKO\s+(?=will|would|can|could|may|is|are|has|have|requires?|needs?|provides?|offers?|sends?)/g)) {
      const start = m.index!;
      out.push(finding(text, {
        ruleId: "acko:we", category: "voice", severity: "warning",
        message: `Say "we", not "ACKO", when you're also saying "you" — it creates distance`,
        guideRef: GRAMMAR_STYLE + 'Refer to ACKO as "we"',
        start, end: start + 4, suggestion: start === 0 || /[.!?]\s*$/.test(text.slice(0, start)) ? "We" : "we", autoFixable: false,
      }));
    }
  }
  return out;
};

const FILLER_PLEASE_VERBS = "check|review|read|note|see|look|view";

/** "Please" softens bad news, asks someone to wait, or asks for effort. In front
 *  of a routine glance at something, it's filler. */
export const checkPlease: CheckFn = (text) => {
  const m = new RegExp(String.raw`^(\s*)(Please\s+)(?=(?:${FILLER_PLEASE_VERBS})\b)`, "i").exec(text);
  if (!m) return [];
  const start = m[1].length;
  const rest = text.slice(start + m[2].length);
  return [
    finding(text, {
      ruleId: "please:filler", category: "voice", severity: "suggestion",
      message: `"Please" adds nothing here — use it to soften bad news, ask someone to wait, or ask for extra effort`,
      guideRef: GRAMMAR_STYLE + 'Use "please" purposefully',
      start, end: start + m[2].length + 1,
      suggestion: rest.charAt(0).toUpperCase(), autoFixable: false,
    }),
  ];
};

/** "Never follow 'sorry' with 'but'. It cancels the apology." */
export const checkSorryBut: CheckFn = (text) => {
  const out: Finding[] = [];
  for (const m of text.matchAll(/\bsorry\b[^.!?]{0,80}?,?\s+\bbut\b/gi)) {
    out.push(finding(text, {
      ruleId: "sorry-but", category: "voice", severity: "warning",
      message: `Never follow "sorry" with "but" — it cancels the apology`,
      guideRef: "Patterns and components > Error states > Use \"sorry\" only when it's ACKO's fault",
      start: m.index!, end: m.index! + m[0].length,
    }));
  }
  return out;
};

/* ── Buttons ─────────────────────────────────────────────────────────────── */

const SPEED_ADVERBS = /\b(quickly|fast|instantly|easily|in minutes|in seconds|in no time|hassle-free)\b/gi;

export const checkButtonCopy: CheckFn = (text, contentType) => {
  if (contentType !== "cta") return [];
  const out: Finding[] = [];

  for (const m of text.matchAll(/\byour\b/gi)) {
    out.push(finding(text, {
      ruleId: "cta:first-person", category: "cta", severity: "suggestion",
      message: `Write buttons as the user would think them — "my", not "your"`,
      guideRef: CTAS + "Write from the user's point of view",
      start: m.index!, end: m.index! + m[0].length, suggestion: matchCase(m[0], "my"), autoFixable: false,
    }));
  }

  for (const m of text.matchAll(/\bclick(?:\s+(?:here|the button|on))?\b/gi)) {
    out.push(finding(text, {
      ruleId: "cta:click", category: "cta", severity: "warning",
      message: `Say what the button does, not that it's clicked`,
      guideRef: CTAS + "Keep it short",
      start: m.index!, end: m.index! + m[0].length,
    }));
  }

  for (const m of text.matchAll(SPEED_ADVERBS)) {
    out.push(finding(text, {
      ruleId: "cta:speed-adverb", category: "cta", severity: "suggestion",
      message: `A number is more convincing than "${m[0]}" — say how many minutes or steps, and only if the flow delivers it`,
      guideRef: CTAS + "Use numbers for speed and effort",
      start: m.index!, end: m.index! + m[0].length,
    }));
  }
  return out;
};

/** "RENEW NOW" is shouting; sentence case it, keeping ACKO in capitals. */
export const checkAllCaps: CheckFn = (text, contentType) => {
  if (!["cta", "heading", "subtext"].includes(contentType)) return [];
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 5 || text !== text.toUpperCase() || !/\s/.test(text.trim())) return [];
  const lowered = text.toLowerCase().replace(/\backo\b/g, "ACKO");
  const fixed = lowered.charAt(0).toUpperCase() + lowered.slice(1);
  return [
    finding(text, {
      ruleId: "casing:all-caps", category: "casing", severity: "warning",
      message: "Sentence case, always — capital letters only for the first word and for ACKO",
      guideRef: CTAS + "Sentence case, always",
      start: 0, end: text.length, suggestion: fixed, autoFixable: false,
    }),
  ];
};

/* ── Headings ────────────────────────────────────────────────────────────── */

const HEADING_WORDS_BEFORE_WRAP = 12;

export const checkHeadingCopy: CheckFn = (text, contentType) => {
  if (contentType !== "heading") return [];
  const out: Finding[] = [];

  const greeting = /^\s*(?:[Hh]i|[Hh]ello|[Hh]ey|[Dd]ear)\s+(?:\{[^}]+\}|[A-Z][a-z]+)\b/.exec(text);
  const placeholder = /\{[^}]*name[^}]*\}/i.exec(text);
  const hit = greeting ?? placeholder;
  if (hit) {
    out.push(finding(text, {
      ruleId: "heading:user-name", category: "format", severity: "warning",
      message: "Keep names and custom text out of headings — it changes the line length and can break the meaning",
      guideRef: "Patterns and components > Headings and subtext > No user names or custom text in headings",
      start: hit.index, end: hit.index + hit[0].length,
    }));
  }

  const words = text.trim().split(/\s+/).length;
  if (words > HEADING_WORDS_BEFORE_WRAP) {
    out.push(finding(text, {
      ruleId: "heading:length", category: "readability", severity: "suggestion",
      message: `${words} words may run past two lines — a long heading usually squeezes two ideas into one`,
      guideRef: "Patterns and components > Headings and subtext > Stay under 2 lines",
      start: 0, end: text.length,
    }));
  }
  return out;
};

/* ── Body copy ───────────────────────────────────────────────────────────── */

/** "Fragments feel incomplete … write in full sentences: subject, verb, outcome." */
export const checkFragment: CheckFn = (text, contentType) => {
  if (contentType !== "body") return [];
  const trimmed = text.trim();
  if (trimmed.split(/\s+/).length < 4 || !/[.]$/.test(trimmed)) return [];
  // "For identity verification and claim processing purposes." — opens on a
  // preposition and never names who does what. A pronoun anywhere makes it a clause.
  const prepositionLed = /^(?:for|with|by|in|on|under|using|via|per|as per)\b/i.test(trimmed);
  const hasClause = /\b(?:we|you|your|i|they|it|he|she|this|that|there|is|are|was|were|has|have|had|gets?|can|will|must|should|covers?|includes?|means?|pays?|offers?|gives?|lets?|needs?|takes?)\b/i;
  if (prepositionLed && !hasClause.test(trimmed)) {
    return [fragmentFinding(text)];
  }
  try {
    const terms = (nlp(trimmed).json() as { terms: { tags: string[] }[] }[]).flatMap((s) => s.terms);
    // "-ing" words ("processing") and nouns tagged as verbs don't make a clause.
    const finite = terms.some((t) => t.tags.includes("Verb") && !t.tags.includes("Gerund") && !t.tags.includes("Noun"));
    if (finite) return [];
  } catch {
    return [];
  }
  return [fragmentFinding(text)];
};

const fragmentFinding = (text: string): Finding =>
  finding(text, {
    ruleId: "body:fragment", category: "readability", severity: "suggestion",
    message: "This reads as a fragment — write a full sentence with a subject, a verb and an outcome",
    guideRef: "Patterns and components > Body copy > Use full sentences",
    start: 0, end: text.length,
  });

/* ── Phrases the guide names, with the rule each one breaks ──────────────── */

interface Phrase { pattern: RegExp; message: string; guideRef: string; severity: Severity; category: Category }

const PHRASES: Phrase[] = [
  {
    pattern: /\b(?:we\s+(?:are|['’]re)\s+pleased\s+to\s+inform\s+you|pleased\s+to\s+inform\s+you|we\s+would\s+like\s+to\s+inform\s+you)\b/gi,
    message: "Lead with what happened or what the user gets, not with the announcement",
    guideRef: "Patterns and components > Body copy > Lead with the user's outcome", severity: "warning", category: "readability",
  },
  {
    pattern: /\b(?:we\s+regret\s+to\s+inform\s+you|unfortunate\s+news|(?:some\s+)?bad\s+news|disheartening|disappointing)\b/gi,
    message: "Get to the point — softening the news first delays it and reads as evasive",
    guideRef: "Patterns and components > Error states > Deliver bad news plainly", severity: "warning", category: "voice",
  },
  {
    pattern: /\b(?:huge\s+fines?|financial\s+loss|at\s+risk\s+of|warning!)/gi,
    message: "Alerts should be useful, not alarming — state the risk plainly and give the user a way to act",
    guideRef: "Patterns and components > Alert and nudge cards > Helpful, not alarmist", severity: "warning", category: "voice",
  },
  {
    pattern: /\b(?:let\s+your\s+family\s+suffer|ruin\s+everything|could\s+ruin)\b/gi,
    message: "Don't use fear as the hook — name what's at stake plainly and let it land",
    guideRef: "Writing for products > Health > How we approach health insurance", severity: "warning", category: "voice",
  },
  {
    pattern: /\b(?:woohoo|yay|hooray|great\s+news|congratulations)\b/gi,
    message: "Stay composed — no over-celebration, especially around claims, payments and health",
    guideRef: "Patterns and components > Success states > Claims and emergencies: stay composed", severity: "warning", category: "voice",
  },
  {
    pattern: /(?:\*\s*)?\b(?:subject\s+to\s+(?:the\s+)?(?:policy\s+wording|terms(?:\s+and\s+conditions)?)|(?:applicable\s+)?terms\s+and\s+conditions\s+apply)\b/gi,
    message: "State the actual condition where people will see it, instead of pointing to the small print",
    guideRef: "Patterns and components > Disclosure and helper text > Make the catch visible", severity: "warning", category: "compliance",
  },
  {
    pattern: /\b(?:payable\s+by\s+you|shall\s+be\s+borne)\b/gi,
    message: "Say it plainly — who pays what, in everyday words",
    guideRef: "Foundations > Voice and tone > Plainspoken", severity: "suggestion", category: "readability",
  },
  {
    pattern: /\bmade\s+a\s+decision\s+(?:on|about|regarding)\b/gi,
    message: "Use the shorter word — \"decided\" says it in one",
    guideRef: "Accessibility and inclusion > Readability > Choose the shorter, simpler word", severity: "suggestion", category: "readability",
  },
  {
    pattern: /\b(?:just\s+)?around\s+the\s+corner|slip\s+through(?:\s+the\s+cracks)?|piece\s+of\s+cake|on\s+the\s+same\s+page|hit\s+the\s+ground\s+running|touch\s+base|low-hanging\s+fruit\b/gi,
    message: "Idioms don't translate — say what you mean literally",
    guideRef: "Accessibility and inclusion > Localisation and translation > Write for translation first", severity: "suggestion", category: "readability",
  },
];

export const checkNamedPhrases: CheckFn = (text) => {
  const out: Finding[] = [];
  for (const phrase of PHRASES) {
    for (const m of text.matchAll(phrase.pattern)) {
      out.push(finding(text, {
        ruleId: `phrase:${m[0].toLowerCase().trim().replace(/\s+/g, "-")}`,
        category: phrase.category, severity: phrase.severity, message: phrase.message, guideRef: phrase.guideRef,
        start: m.index!, end: m.index! + m[0].length,
      }));
    }
  }
  return out;
};

/** Casing > policy and plan names are proper nouns, so they take Title Case */
export const checkPolicyNames: CheckFn = (text) =>
  findPolicyNames(text)
    .filter((n) => n.text !== n.titled)
    .map((n) => finding(text, {
      ruleId: "casing:policy-name",
      category: "casing",
      severity: "warning",
      message: `Policy and plan names are proper nouns — write "${n.titled}" in Title Case`,
      guideRef: "Foundations > Styles and standards > Casing",
      start: n.start, end: n.end,
      suggestion: n.titled,
      autoFixable: true,
    }));

/** Helper text answers the question the field asks. */
export const checkHelperText: CheckFn = (text, contentType) => {
  if (contentType !== "helper") return [];
  const out: Finding[] = [];
  const trimmed = text.trim();
  if (/^this\s+field\s+is\s+(?:mandatory|required)\W*$/i.test(trimmed)) {
    out.push(finding(text, {
      ruleId: "helper:mandatory", category: "readability", severity: "warning",
      message: "Tell people exactly what to enter, not that the field is required",
      guideRef: "Patterns and components > Disclosure and helper text > Answer the field question",
      start: 0, end: text.length,
    }));
  }
  const here = /\s+here\W*$/i.exec(trimmed);
  if (here && /^please\b/i.test(trimmed)) {
    out.push(finding(text, {
      ruleId: "helper:here", category: "readability", severity: "suggestion",
      message: `Drop "Please" and "here" — helper text sits under the field, so just say what to enter`,
      guideRef: "Patterns and components > Disclosure and helper text > Answer the field question",
      start: 0, end: text.length,
    }));
  }
  return out;
};

/* ── Inclusive language: a person described, then "he" or "she" ──────────── */

const ROLE_NOUN = /\b(?:doctor|nurse|agent|employee|customer|policyholder|claimant|driver|applicant|person|someone|user|member|nominee|surgeon|manager|advisor|adviser)\b/i;

export const checkGenderedPronoun: CheckFn = (text) => {
  const role = ROLE_NOUN.exec(text);
  if (!role) return [];
  const out: Finding[] = [];
  for (const m of text.matchAll(/\b(he|she|he['’]ll|she['’]ll|he['’]s|she['’]s|him|his)\b/gi)) {
    if (m.index! < role.index) continue;
    out.push(finding(text, {
      ruleId: "inclusive:pronoun", category: "inclusive", severity: "warning",
      message: `Don't assume gender for "${role[0]}" — rewrite with "they" or reword the sentence`,
      guideRef: "Accessibility and inclusion > Inclusive language > Use gender neutral language",
      start: m.index!, end: m.index! + m[0].length,
    }));
  }
  return out;
};

export const standardsChecks: CheckFn[] = [
  checkCurrencyForms,
  checkTimeFormat,
  checkDateForm,
  checkRanges,
  checkAmpersand,
  checkBrackets,
  checkContractions,
  checkAckoVoice,
  checkPlease,
  checkSorryBut,
  checkButtonCopy,
  checkAllCaps,
  checkHeadingCopy,
  checkFragment,
  checkNamedPhrases,
  checkPolicyNames,
  checkHelperText,
  checkGenderedPronoun,
];

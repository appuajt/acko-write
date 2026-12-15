import type { CheckFn, ContentType, Finding } from "../types";
import { makeFinding } from "../util";

/**
 * Push notification and WhatsApp copy follow their own rules, not the in-app UX
 * guide: different limits, different casing, different punctuation. Every rule
 * here comes from ACKO's comms rules for the two channels, and nothing is added.
 * Only what can be judged from the words alone is checked — whether a push
 * title is a hook rather than a label still needs a person.
 */

export const CHANNEL_TYPES: ContentType[] = ["pn-title", "pn-body", "wa-header", "wa-body", "wa-cta"];
export const isChannelType = (type: ContentType): boolean => CHANNEL_TYPES.includes(type);

const PN = "Push notifications > ";
const WA = "WhatsApp > ";

/** Characters as a reader counts them: an emoji is one, even when it is several
 *  code points joined together. */
type Segmenter = new (locale?: string, options?: { granularity: "grapheme" }) => { segment(text: string): Iterable<unknown> };

function length(text: string): number {
  try {
    const { Segmenter } = Intl as unknown as { Segmenter: Segmenter };
    return [...new Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
  } catch {
    return Array.from(text).length;
  }
}

const EMOJI = /\p{Extended_Pictographic}/u;
const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

function whole(text: string, ruleId: string, severity: Finding["severity"], message: string, guideRef: string): Finding {
  return makeFinding({
    ruleId,
    category: "readability",
    severity,
    message,
    guideRef,
    start: 0,
    end: text.length,
    text,
    autoFixable: false,
  });
}

function span(
  text: string,
  start: number,
  end: number,
  ruleId: string,
  severity: Finding["severity"],
  message: string,
  guideRef: string,
  suggestion?: string,
): Finding {
  return makeFinding({
    ruleId,
    category: "word-choice",
    severity,
    message,
    guideRef,
    start,
    end,
    text: text.slice(start, end),
    suggestion,
    autoFixable: suggestion !== undefined,
  });
}

/* ── Length limits ───────────────────────────────────────────────────────── */

export const checkChannelLength: CheckFn = (text, type) => {
  const n = length(text.trim());
  if (type === "pn-title" && n > 30) {
    return [whole(text, "pn:title-length", "error", `Push titles are 30 characters or fewer, spaces and emoji included. This one is ${n}.`, PN + "Title")];
  }
  if (type === "wa-header" && n > 40) {
    return [whole(text, "wa:header-length", "error", `WhatsApp headers are 40 characters or fewer, spaces and emoji included. This one is ${n}.`, WA + "Header")];
  }
  if (type === "wa-body" && n > 500) {
    return [whole(text, "wa:body-length", "error", `WhatsApp body copy is capped at 500 characters. This one is ${n}.`, WA + "Body")];
  }
  if (type === "wa-body" && n > 400) {
    return [whole(text, "wa:body-long", "suggestion", `Aim for 350 to 400 characters. This one is ${n}, and only the first 5 lines show before "Read more".`, WA + "Body")];
  }
  return [];
};

/* ── Push notifications ──────────────────────────────────────────────────── */

export const checkPushBody: CheckFn = (text, type) => {
  if (type !== "pn-body") return [];
  const out: Finding[] = [];

  const opener = /^\s*(?:hey|hi|hello)\b[!,.\s]|^\s*did you know\b/i.exec(text);
  if (opener) {
    out.push(span(text, opener.index, opener.index + opener[0].trimEnd().length, "pn:filler-opener", "warning",
      'Skip filler openers like "Hey!" or "Did you know?" and start with the message', PN + "Body"));
  }

  // Previews get cut off, so an emoji in the middle of a sentence is also one
  // more thing in the way. The title's emoji is enough.
  for (const match of text.matchAll(/\p{Extended_Pictographic}️?(?=\s*[\p{L}\p{N}])/gu)) {
    out.push(span(text, match.index!, match.index! + match[0].length, "pn:emoji-mid-sentence", "warning",
      "No emojis mid-sentence in the body. The title's emoji is enough.", PN + "Body"));
  }

  if (!/\btap\b/i.test(text)) {
    out.push(whole(text, "pn:no-tap-prompt", "suggestion",
      'End with a short action prod, like "Tap to activate." or "Tap here to know more."', PN + "Body"));
  }
  return out;
};

/** Both the title and the body: at most one "!" in the whole message. */
export const checkChannelExclamation: CheckFn = (text, type) => {
  if (type !== "pn-title" && type !== "pn-body") return [];
  const marks = [...text.matchAll(/!/g)];
  if (marks.length < 2) return [];
  const second = marks[1].index!;
  return [span(text, second, second + 1, "pn:exclamation", "warning",
    "Use at most one ! in a push notification", PN + (type === "pn-title" ? "Title" : "Body"))];
};

/* ── WhatsApp ────────────────────────────────────────────────────────────── */

/** A line that starts a list item: a typed bullet, a tick, or a lead emoji. */
const BULLET = /^[ \t]*([•·▪◦‣⁃●○■□–—*-]|✅|✔️?|☑️?|\p{Extended_Pictographic}️?)[ \t]+(?=\S)/u;

export const checkWhatsAppBody: CheckFn = (text, type) => {
  if (type !== "wa-body") return [];
  const out: Finding[] = [];

  // "Hi {Name}," spends the first of five visible lines on nothing.
  const greeting = /^\s*(?:hi|hello|hey|dear)\b[^\n.!?]{0,40}?[,!]/i.exec(text);
  if (greeting) {
    out.push(span(text, greeting.index, greeting.index + greeting[0].trimEnd().length, "wa:greeting", "warning",
      'Don\'t open with "Hi {Name},". Only the first 5 lines show, so work the name into a sentence instead.', WA + "Body"));
  }

  // Emojis belong on bullets or at the end of a sentence, never in the middle.
  let offset = 0;
  for (const line of text.split("\n")) {
    const body = line.replace(BULLET, (m) => " ".repeat(m.length));
    for (const match of body.matchAll(/\p{Extended_Pictographic}️?(?=[ \t]*[\p{L}\p{N}])/gu)) {
      out.push(span(text, offset + match.index!, offset + match.index! + match[0].length, "wa:emoji-mid-sentence", "warning",
        "Keep emojis to the end of a sentence or the start of a bullet, not the middle", WA + "Emoji"));
    }
    offset += line.length + 1;
  }

  // Bullets: three or fewer each lead with an emoji; four or more share one marker.
  const lines = text.split("\n");
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const bullets = lines
    .map((line, i) => ({ i, marker: BULLET.exec(line) }))
    .filter((b): b is { i: number; marker: RegExpExecArray } => b.marker !== null);

  if (bullets.length > 0 && bullets.length <= 3) {
    for (const b of bullets) {
      if (EMOJI.test(b.marker[1]) || b.marker[1] === "✅") continue;
      const from = starts[b.i] + b.marker.index + b.marker[0].indexOf(b.marker[1]);
      out.push(span(text, from, from + b.marker[1].length, "wa:bullet-emoji", "warning",
        "With three bullets or fewer, start each with a relevant emoji, like 🛞 or 🔋", WA + "Bullets"));
    }
  } else if (bullets.length >= 4) {
    const markers = new Set(bullets.map((b) => b.marker[1]));
    if (markers.size > 1) {
      const second = bullets.find((b) => b.marker[1] !== bullets[0].marker[1])!;
      const from = starts[second.i] + second.marker.index + second.marker[0].indexOf(second.marker[1]);
      out.push(span(text, from, from + second.marker[1].length, "wa:bullet-marker", "warning",
        "With four or more bullets, use one marker for all of them. ✅ suits what's included or covered.", WA + "Bullets"));
    }
  }
  return out;
};

const GENERIC_CTA = /^(?:click here|tap here|learn more|know more|tap to (?:learn|know) more|read more|find out more|more info(?:rmation)?)\b/i;

export const checkWhatsAppCta: CheckFn = (text, type) => {
  if (type !== "wa-cta") return [];
  const out: Finding[] = [];
  const n = wordCount(text);
  if (n > 4) {
    out.push(whole(text, "wa:cta-length", "warning",
      `WhatsApp CTAs are 4 words or fewer. This one is ${n}.`, WA + "CTA"));
  }
  if (GENERIC_CTA.test(text.trim())) {
    out.push(whole(text, "wa:cta-generic", "warning",
      'Use a CTA tied to the product, like "Explore RSA" or "View health plans", not a generic one', WA + "CTA"));
  }
  return out;
};

/* ── Both channels ───────────────────────────────────────────────────────── */

const FUNCTIONAL = /\b(accounts?|subscriptions?|platforms?|portals?)\b/gi;

/** Plain, user-forward words: "active for you", not "active on your account". */
export const checkChannelLanguage: CheckFn = (text, type) => {
  if (!isChannelType(type) || type === "wa-cta") return [];
  const out: Finding[] = [];
  for (const match of text.matchAll(FUNCTIONAL)) {
    out.push(span(text, match.index!, match.index! + match[0].length, `channel:functional-term:${match[0].toLowerCase()}`, "suggestion",
      `Avoid functional words like "${match[0]}". Say it in plain, human language.`, "Push notifications and WhatsApp > Language"));
  }
  const dashes = [...text.matchAll(/—/g)];
  if (dashes.length > 1) {
    const second = dashes[1].index!;
    out.push(span(text, second, second + 1, "channel:em-dash", "suggestion",
      "One em dash at most. Try a comma, a colon or a new sentence.", "Push notifications and WhatsApp > Language"));
  }
  return out;
};

export const channelChecks: CheckFn[] = [
  checkChannelLength,
  checkPushBody,
  checkChannelExclamation,
  checkWhatsAppBody,
  checkWhatsAppCta,
  checkChannelLanguage,
];

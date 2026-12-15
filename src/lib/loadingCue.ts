/**
 * Recognising loading-state copy from what it says.
 *
 * Names are the better evidence, but plenty of loading copy sits in a plain text
 * layer with a name like "Text". These cues are deliberately narrow: they only
 * look at short strings, and each one is something loading copy does and ordinary
 * copy rarely does. They return what they saw, so the panel can show it.
 */
const MAX_WORDS = 14;

const WAIT_PHRASE = /^(please\s+wait|just\s+a\s+(?:moment|sec|second)|one\s+moment|hang\s+tight|hold\s+on(?!\s+to\b))\b/i;

/** "We're checking your documents" — an action in progress, in the present tense. */
const WORKING_ON_IT =
  /^(?:we['’]re|we\s+are)\s+(?:checking|verifying|fetching|processing|loading|finding|searching|looking|working|getting|setting\s+up|reviewing|confirming|calculating)\b/i;

/** A gerund on its own or with an object — "Loading", "Fetching your quotes" — but
 *  not a noun phrase: "Processing fee" and "Checking account" are labels. */
const GERUND_OPENER =
  /^(?:loading|fetching|processing|verifying|checking|searching|connecting|uploading|downloading)(?:\s*$|\s+(?:your|the|our|my|this|these|all|for|a|an)\b)/i;

/** Loading copy is short and doesn't end like a sentence or a question. */
const GERUND_MAX_WORDS = 7;

const TAKES_TIME = /\bthis\s+(?:usually\s+|may\s+|can\s+|might\s+|will\s+)?takes?\b/i;

export function loadingCue(text: string, { ellipsisAlone = true } = {}): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat || flat.split(" ").length > MAX_WORDS) return null;

  if (ellipsisAlone && /(?:\.{3}|…)\s*$/.test(flat)) return "it ends with an ellipsis";
  if (WAIT_PHRASE.test(flat)) return "it asks you to wait";
  if (WORKING_ON_IT.test(flat)) return "it says what's being worked on";
  if (
    GERUND_OPENER.test(flat) &&
    flat.split(" ").length <= GERUND_MAX_WORDS &&
    !/[.?!]$/.test(flat)
  ) {
    return "it names something in progress";
  }
  if (TAKES_TIME.test(flat)) return "it says how long it will take";
  return null;
}

/** The only copy on its screen, one line, ending in an ellipsis. No length limit:
 *  with nothing else on the screen, "Fetching the best quotes for your car…" is
 *  still just a loading message. */
export function loneEllipsisCue(text: string): string | null {
  const flat = text.trim();
  if (!flat || /[\n\u2028\u2029]/.test(flat)) return null;
  if (!/(?:\.{3}|…)$/.test(flat)) return null;
  return "it's the only line on the screen and ends with an ellipsis";
}

/** Wording that says "this is loading copy" without leaning on the ellipsis, so a
 *  trailing "…" can be judged on its own: "Verifying your details…" is loading,
 *  "Your claim is almost there…" is just trailing off. */
export const loadingWording = (text: string): string | null => loadingCue(text, { ellipsisAlone: false });

/** A screen called "Loading", "Loader" or "Processing" with only a few lines of
 *  text on it is a loading screen, whatever its text layers are named. The count
 *  matters: "Processing fee breakup" is a normal screen with plenty on it. */
const LOADING_SCREEN_NAME = /\b(loading|loader|processing|skeleton|spinner|shimmer|waiting)\b/i;
const MAX_TEXTS_ON_LOADING_SCREEN = 6;

export function loadingScreenCue(screenName: string, textCount: number): string | null {
  if (textCount < 1 || textCount > MAX_TEXTS_ON_LOADING_SCREEN) return null;
  return LOADING_SCREEN_NAME.test(screenName) ? `the screen is called “${screenName.trim()}”` : null;
}

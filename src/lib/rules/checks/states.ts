import type { CheckFn, Finding } from "../types";
import { makeFinding } from "../util";

const VAGUE_TIMING = /\b(soon|shortly|in a while|some time|asap|momentarily)\b/gi;
/** Any way of saying when: a number, "tomorrow", "within", "by Friday", "right away". */
const HAS_TIMELINE =
  /\b(\d|tomorrow|today|tonight|now|within|immediately|right away|instantly|next (?:business )?day|this (?:week|month))\b/i;
const HAS_SPECIFIC_TIME = /\b\d+\s*(second|minute|min|hour|hr|day|week|business day)/i;

/** Alert and nudge cards > Use exact numbers, not approximations */
export const checkVagueTiming: CheckFn = (text, contentType) => {
  // Vague timing is vague wherever it appears, not just in alerts.
  if (["cta", "heading"].includes(contentType)) return [];
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = VAGUE_TIMING.exec(text)) !== null) {
    // "as soon as you can", "how soon you're covered" — an idiom, not a promise.
    if (/\b(?:as|how)\s*$/i.test(text.slice(0, match.index)) || /^soon\s+as\b/i.test(text.slice(match.index))) continue;
    findings.push(
      makeFinding({
        ruleId: "state:vague-timing",
        category: "state",
        severity: "warning",
        message: `"${match[0]}" is vague — give the actual number, like "3 days" or "up to 2 hours"`,
        guideRef: "Patterns and components > Alert and nudge cards > Use exact numbers, not approximations",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        autoFixable: false,
      }),
    );
  }
  VAGUE_TIMING.lastIndex = 0;
  return findings;
};

/** Loading states > Give a time estimate */
/** A slow process: the guide wants a time when something takes "more than a few
 *  seconds". "Verifying your payment details…" is quick; "Your claim is being
 *  reviewed" is not, so only copy about a slow process needs an estimate. */
const SLOW_PROCESS = /\b(being (?:processed|reviewed|verified|checked|assessed)|under review|reviewing|in review)\b/i;

export const checkLoadingEstimate: CheckFn = (text, contentType) => {
  // Only on a loading screen. "Your claim is under review" elsewhere is a status,
  // which the guide explicitly allows: "a state description isn't passive voice".
  if (contentType !== "loading") return [];
  if (!SLOW_PROCESS.test(text) || HAS_SPECIFIC_TIME.test(text) || HAS_TIMELINE.test(text)) return [];
  return [
    makeFinding({
      ruleId: "state:loading-estimate",
      category: "state",
      severity: "suggestion",
      message: "No time estimate — a specific estimate is more reassuring than silence",
      guideRef: "Patterns and components > Loading states > Give a time estimate",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
      autoFixable: false,
    }),
  ];
};

/** Loading states > Name what's happening: "Please wait…" and "Processing your
 *  request…" tell the user nothing about what the system is actually doing. */
const GENERIC_LOADING = /^(?:please wait|processing(?: your request)?|loading|just a moment|one moment|hang tight|working on it)\W*$/i;

export const checkVagueLoading: CheckFn = (text, contentType) => {
  if (!["loading", "generic"].includes(contentType)) return [];
  const flat = text.trim();
  if (!GENERIC_LOADING.test(flat)) return [];
  return [
    makeFinding({
      ruleId: "state:vague-loading",
      category: "state",
      severity: "warning",
      message: `"${flat.replace(/\W+$/, "")}" doesn't say what's happening — name the specific action, like "Verifying your payment details"`,
      guideRef: "Patterns and components > Loading states > Name what's happening",
      start: 0,
      end: text.length,
      scope: "document",
      text: flat,
      autoFixable: false,
    }),
  ];
};

/** Error states > No "Oops", stay calm */
export const checkOops: CheckFn = (text) => {
  const regex = /\b(oops|uh-oh|whoops|yikes)\b/gi;
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "state:oops",
        category: "state",
        severity: "error",
        message: `Drop "${match[0]}" — stay calm and say what happened`,
        guideRef: "Patterns and components > Error states > No \"Oops\": stay calm",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        autoFixable: false,
      }),
    );
  }
  return findings;
};

/** Empty states > State what's absent, not what went wrong */
export const checkEmptyStateTone: CheckFn = (text, contentType) => {
  if (contentType !== "empty") return [];
  const regex = /\b(sorry|error|failed|failure|problem|wrong)\b/gi;
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "state:empty-tone",
        category: "state",
        severity: "warning",
        message: `An empty state isn't a failure — "${match[0]}" reads like something broke`,
        guideRef: "Patterns and components > Empty states > State what's absent, not what went wrong",
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        autoFixable: false,
      }),
    );
  }
  return findings;
};

/** We always > Give the next step */
export const checkNextStep: CheckFn = (text, contentType) => {
  // The guide says every error needs a recovery path. For empty states it says
  // "where it makes sense", and its own success and alert examples stop at the
  // confirmation or the number — so only errors are held to this.
  if (contentType !== "error") return [];
  const hasAction =
    /\b(try again|check|add|renew|upload|call|contact|tap|select|enter|download|update|retry|choose|pick|rebook|reschedule|book|resubmit|submit|reply|share|send|scan|open|visit|go to|log in|sign in|reach out|write to|pull down|refresh|we['’]ll|we will)\b/i.test(text);
  if (hasAction) return [];
  return [
    makeFinding({
      ruleId: "state:no-next-step",
      category: "state",
      severity: "warning",
      message: "No next step — every message should answer \"what should I do now?\"",
      guideRef: "Foundations > Universal writing rules > We always",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
      autoFixable: false,
    }),
  ];
};

/** Alert and nudge cards > Trigger + consequence + action */
export const checkAlertFormula: CheckFn = (text, contentType) => {
  if (contentType !== "alert") return [];
  const hasNumber = /\d/.test(text);
  const hasConsequence = /\b(to avoid|so that|or you|otherwise|before|expires|lapse|fine|penalty|lose)\b/i.test(text);
  // An exact number is already the "specific" half of the rule, and the guide's
  // own "₹2,500 is due in 2 days" stops there.
  if (hasNumber) return [];
  const missing = [!hasNumber && "an exact number", !hasConsequence && "the consequence"].filter(Boolean);
  const findings: Finding[] = [
    makeFinding({
      ruleId: "state:alert-formula",
      category: "state",
      severity: "suggestion",
      message: `Alerts follow trigger + consequence + action — this is missing ${missing.join(" and ")}`,
      guideRef: "Patterns and components > Alert and nudge cards > Trigger + consequence + action",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
      autoFixable: false,
    }),
  ];
  return findings;
};

/** Success states > Claims and emergencies stay composed */
export const checkSuccessSpecifics: CheckFn = (text, contentType) => {
  if (contentType !== "success") return [];
  if (HAS_TIMELINE.test(text)) return [];
  return [
    makeFinding({
      ruleId: "state:success-specifics",
      category: "state",
      severity: "suggestion",
      message: "Confirm, then give a specific timeline — an actual timeframe beats \"shortly\"",
      guideRef: "Patterns and components > Success states > Include timelines and specifics",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
      autoFixable: false,
    }),
  ];
};

export const stateChecks: CheckFn[] = [
  checkVagueTiming,
  checkLoadingEstimate,
  checkVagueLoading,
  checkOops,
  checkEmptyStateTone,
  checkNextStep,
  checkAlertFormula,
  checkSuccessSpecifics,
];

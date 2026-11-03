import type { CheckFn, Finding } from "../types";
import { makeFinding } from "../util";

const VAGUE_TIMING = /\b(soon|shortly|in a while|some time|asap|momentarily)\b/gi;
const HAS_SPECIFIC_TIME = /\b\d+\s*(second|minute|min|hour|hr|day|week|business day)/i;

/** Alert and nudge cards > Use exact numbers, not approximations */
export const checkVagueTiming: CheckFn = (text, contentType) => {
  // Vague timing is vague wherever it appears, not just in alerts.
  if (["cta", "heading"].includes(contentType)) return [];
  const findings: Finding[] = [];
  let match: RegExpExecArray | null;
  while ((match = VAGUE_TIMING.exec(text)) !== null) {
    findings.push(
      makeFinding({
        ruleId: "state:vague-timing",
        category: "state",
        severity: "warning",
        message: `"${match[0]}" is vague — give the actual number, like "3 days" or "up to 2 hours"`,
        guideRef: "Alert and nudge cards > Use exact numbers",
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
export const checkLoadingEstimate: CheckFn = (text, contentType) => {
  if (contentType !== "loading" || HAS_SPECIFIC_TIME.test(text)) return [];
  return [
    makeFinding({
      ruleId: "state:loading-estimate",
      category: "state",
      severity: "suggestion",
      message: "No time estimate — a specific estimate is more reassuring than silence",
      guideRef: "Patterns and components > Loading states",
      start: 0,
      end: text.length,
      scope: "document",
      text: text.trim(),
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
        guideRef: "Patterns and components > Error states",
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
        guideRef: "Patterns and components > Empty states",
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
  if (!["error", "empty", "success", "alert"].includes(contentType)) return [];
  const hasAction =
    /\b(try again|check|add|renew|upload|call|contact|tap|select|enter|download|update|retry|choose)\b/i.test(text);
  if (hasAction) return [];
  return [
    makeFinding({
      ruleId: "state:no-next-step",
      category: "state",
      severity: "warning",
      message: "No next step — every message should answer \"what should I do now?\"",
      guideRef: "Universal writing rules > Give the next step",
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
  if (hasNumber && hasConsequence) return [];
  const missing = [!hasNumber && "an exact number", !hasConsequence && "the consequence"].filter(Boolean);
  const findings: Finding[] = [
    makeFinding({
      ruleId: "state:alert-formula",
      category: "state",
      severity: "suggestion",
      message: `Alerts follow trigger + consequence + action — this is missing ${missing.join(" and ")}`,
      guideRef: "Patterns and components > Alert and nudge cards",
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
  if (/\b\d/.test(text)) return [];
  return [
    makeFinding({
      ruleId: "state:success-specifics",
      category: "state",
      severity: "suggestion",
      message: "Confirm, then give a specific timeline — an actual timeframe beats \"shortly\"",
      guideRef: "Patterns and components > Success states",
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
  checkOops,
  checkEmptyStateTone,
  checkNextStep,
  checkAlertFormula,
  checkSuccessSpecifics,
];

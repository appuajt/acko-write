import {
  checkCurrencySpacing,
  checkCtaPunctuation,
  checkDateComma,
  checkEllipsis,
  checkEmoji,
  checkExclamation,
  checkLakhCrore,
  checkLowercaseI,
  checkSpacing,
  checkOrdinalDates,
  checkSentenceCase,
  checkSpelledNumbers,
  checkTrailingFullStop,
} from "./checks/format";
import {
  checkAgreement,
  checkSubjectVerb,
  checkIndefiniteArticle,
  checkModalOf,
  checkPermissionArticle,
  checkRepeatedWords,
} from "./checks/grammar";
import { checkSpelling } from "./checks/spelling";
import { stateChecks } from "./checks/states";
import {
  checkCtaLength,
  checkCtaVerb,
  checkPassiveVoice,
  checkSentenceLength,
  checkWordyTense,
} from "./checks/structure";
import {
  checkBannedPhrases,
  checkBlameLanguage,
  checkBritishSpelling,
  checkInclusiveLanguage,
  checkSimplerWords,
  checkSuperlatives,
  checkTerminology,
  checkThirdPerson,
} from "./checks/words";
import { standardsChecks } from "./checks/standards";
import { channelChecks, isChannelType } from "./checks/channels";
import type { CheckFn, ContentType, Finding, Severity } from "./types";
import { matchCase, resetFindingIds } from "./util";

const CHECKS: CheckFn[] = [
  // The baseline: a style guide assumes the language underneath it is sound.
  checkSpelling,
  checkRepeatedWords,
  checkModalOf,
  checkIndefiniteArticle,
  checkAgreement,
  checkSubjectVerb,
  checkPermissionArticle,
  checkSimplerWords,
  checkBritishSpelling,
  checkInclusiveLanguage,
  checkBannedPhrases,
  checkSuperlatives,
  checkThirdPerson,
  checkBlameLanguage,
  checkLakhCrore,
  checkLowercaseI,
  checkSpacing,
  checkCurrencySpacing,
  checkSpelledNumbers,
  checkOrdinalDates,
  checkDateComma,
  checkTrailingFullStop,
  checkCtaPunctuation,
  checkExclamation,
  checkEmoji,
  checkEllipsis,
  checkSentenceCase,
  checkCtaLength,
  checkCtaVerb,
  checkSentenceLength,
  checkWordyTense,
  checkPassiveVoice,
  ...stateChecks,
  ...standardsChecks,
];

/** Push and WhatsApp copy keeps the language baseline — spelling and grammar — and
 *  swaps the in-app UX rules for the channels' own. */
const CHANNEL_CHECKS: CheckFn[] = [
  checkSpelling,
  checkRepeatedWords,
  checkModalOf,
  checkIndefiniteArticle,
  checkAgreement,
  checkSubjectVerb,
  checkPermissionArticle,
  checkBritishSpelling,
  checkInclusiveLanguage,
  ...channelChecks,
];

const SEVERITY_RANK: Record<Severity, number> = { error: 3, warning: 2, suggestion: 1 };

/** Drops a finding when a higher-severity one already covers the same span.
 *  Document-scope findings span the whole copy, so they're exempt both ways —
 *  otherwise they'd swallow every inline finding sharing their category. */
function dedupe(findings: Finding[]): Finding[] {
  const sorted = [...findings].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.start - b.start,
  );
  const kept: Finding[] = [];
  for (const finding of sorted) {
    if (finding.scope === "document") {
      kept.push(finding);
      continue;
    }
    const overlaps = kept.some(
      (k) =>
        k.scope === "inline" &&
        k.category === finding.category &&
        finding.start < k.end &&
        k.start < finding.end,
    );
    if (!overlaps) kept.push(finding);
  }
  return kept.sort((a, b) => a.start - b.start);
}

export interface AnalyzeOptions {
  /** The user is at the start of a buying or onboarding journey, where jargon
   *  needs explaining. Everywhere else it's assumed they already know the terms,
   *  and explaining them every time would only be noise. */
  earlyJourney?: boolean;
}

export function analyzeText(text: string, contentType: ContentType, options: AnalyzeOptions = {}): Finding[] {
  if (!text.trim()) return [];
  resetFindingIds();
  const findings: Finding[] = [];
  const checks = isChannelType(contentType)
    ? CHANNEL_CHECKS
    : options.earlyJourney
      ? [...CHECKS, checkTerminology]
      : CHECKS;
  for (const check of checks) {
    try {
      findings.push(...check(text, contentType));
    } catch {
      // A single misbehaving rule shouldn't take down the whole analysis.
    }
  }

  // A rule that knows how to replace its own span can always offer a better
  // version of the whole string, even when it isn't safe to apply unattended.
  return dedupe(findings).map((finding) =>
    finding.alternative || finding.suggestion === undefined || finding.scope === "document"
      ? finding
      : {
          ...finding,
          alternative: (
            text.slice(0, finding.start) +
            matchCase(finding.text, finding.suggestion) +
            text.slice(finding.end)
          ).replace(/\s{2,}/g, " "),
        },
  );
}

export function countBySeverity(findings: Finding[]): Record<Severity, number> {
  return findings.reduce(
    (acc, f) => ({ ...acc, [f.severity]: acc[f.severity] + 1 }),
    { error: 0, warning: 0, suggestion: 0 } as Record<Severity, number>,
  );
}

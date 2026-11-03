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
import type { CheckFn, ContentType, Finding, Severity } from "./types";
import { matchCase, resetFindingIds } from "./util";

const CHECKS: CheckFn[] = [
  // The baseline: a style guide assumes the language underneath it is sound.
  checkSpelling,
  checkRepeatedWords,
  checkModalOf,
  checkIndefiniteArticle,
  checkAgreement,
  checkPermissionArticle,
  checkSimplerWords,
  checkBritishSpelling,
  checkInclusiveLanguage,
  checkBannedPhrases,
  checkSuperlatives,
  checkThirdPerson,
  checkBlameLanguage,
  checkTerminology,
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

export function analyzeText(text: string, contentType: ContentType): Finding[] {
  if (!text.trim()) return [];
  resetFindingIds();
  const findings: Finding[] = [];
  for (const check of CHECKS) {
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

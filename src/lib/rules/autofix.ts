import type { Finding } from "./types";

export interface AutoFixResult {
  correctedText: string;
  appliedCount: number;
}

/** Splices right to left so earlier offsets stay valid as the string changes length. */
export function applyAutoFixes(text: string, findings: Finding[]): AutoFixResult {
  const fixable = findings
    .filter((f) => f.autoFixable && f.suggestion !== undefined)
    .sort((a, b) => b.start - a.start);

  let result = text;
  let applied = 0;
  let lastStart = Number.POSITIVE_INFINITY;

  for (const finding of fixable) {
    if (finding.end > lastStart) continue; // overlapping fix, skip it
    result = result.slice(0, finding.start) + finding.suggestion + result.slice(finding.end);
    lastStart = finding.start;
    applied += 1;
  }

  return { correctedText: result.replace(/\s{2,}/g, " ").trimEnd(), appliedCount: applied };
}

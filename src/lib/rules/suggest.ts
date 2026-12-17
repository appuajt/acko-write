import { applyAutoFixes } from "./autofix";
import { analyzeText, type AnalyzeOptions } from "./engine";
import type { ContentType, Finding, Severity } from "./types";
import { countWords } from "./util";

const RANK: Record<Severity, number> = { error: 3, warning: 2, suggestion: 1 };

/** Most important first. */
export function byImportance<T extends { severity: Severity }>(a: T, b: T): number {
  return RANK[b.severity] - RANK[a.severity];
}

export function worstOf(findings: Finding[]): Severity {
  return findings.reduce<Severity>(
    (acc, f) => (RANK[f.severity] > RANK[acc] ? f.severity : acc),
    "suggestion",
  );
}

export interface Suggested {
  findings: Finding[];
  /** The string to offer, or null when nothing safe can be offered. */
  corrected: string | null;
}

/**
 * The single place a suggestion is chosen, so every surface agrees.
 *
 * Fixes can contradict each other: inlining a definition for "deductible"
 * lengthens a sentence already flagged for being 32 words. A fix that worsens
 * another finding on the same string is not offered.
 */
/** Enough for every combination seen in practice; the cap is only a backstop. */
const MAX_PASSES = 5;

export function suggest(
  text: string,
  contentType: ContentType,
  /** Rules a surface has already satisfied some other way, e.g. a button in the
   *  same frame answers "give the next step". */
  skipRules: string[] = [],
  options: AnalyzeOptions = {},
): Suggested {
  const read = (value: string) =>
    analyzeText(value, contentType, options)
      .filter((f) => !skipRules.includes(f.ruleId))
      .sort(byImportance);

  const findings = read(text);
  if (findings.length === 0) return { findings, corrected: null };

  const tooLong = findings.some((f) => f.ruleId === "readability:sentence-length");
  const limit = countWords(text);

  // One fix can expose or enable the next — dropping "a" from "a timely
  // reminders" leaves "Allow the notifications" to be tidied — so keep applying
  // fixes and re-reading until nothing more applies. Mechanical fixes go first,
  // then rewrites; a string we've already produced ends the loop.
  let current = text;
  const seen = new Set([text]);
  const used = new Set<string>();

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const found = pass === 0 ? findings : read(current);

    const fixed = applyAutoFixes(current, found).correctedText;
    if (fixed !== current && !seen.has(fixed)) {
      seen.add(fixed);
      current = fixed;
      continue;
    }

    const next = found.find(
      (f) =>
        f.alternative &&
        !used.has(f.ruleId) &&
        !(tooLong && countWords(f.alternative) >= limit),
    );
    if (!next?.alternative || seen.has(next.alternative)) break;

    // A rewrite that leaves its own problem in place would otherwise be applied
    // again on the next pass, and again, so each rule gets one go.
    used.add(next.ruleId);
    seen.add(next.alternative);
    current = next.alternative;
  }

  if (current === text) return { findings, corrected: null };

  // A suggestion is only an answer if it clears the issue the card leads with.
  // When the top finding has no rewrite behind it (e.g. "you entered"), the
  // small fixes we did apply would sit under it as though they resolved it.
  const lead = findings[0];
  if (lead?.severity === "error" && read(current).some((f) => f.ruleId === lead.ruleId)) {
    return { findings, corrected: null };
  }

  return { findings, corrected: current };
}

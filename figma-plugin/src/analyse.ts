import { suggest, worstOf } from "../../src/lib/rules/suggest";
import type { Severity } from "../../src/lib/rules/types";
import type { Finding } from "../../src/lib/rules/types";
import type { Reason, ScannedString, Suggestion } from "./messages";

const RANK: Record<Severity, number> = { error: 3, warning: 2, suggestion: 1 };

/** Names the rule behind a finding, and says whether it comes from the style
 *  guide or is a general language check — so nobody has to wonder. */
function reasonFor(finding: Finding): Reason {
  const ref = finding.guideRef;
  if (/^Spelling/.test(ref)) {
    return { message: finding.message, rule: "British English spelling", origin: "spelling" };
  }
  if (/^Grammar —/.test(ref)) {
    return { message: finding.message, rule: "General grammar", origin: "grammar" };
  }
  return {
    message: finding.message,
    rule: ref.split(">").map((part) => part.trim()).join(" › "),
    origin: /^(?:Push notifications|WhatsApp)\b/.test(ref) ? "comms" : "guide",
  };
}

/**
 * Runs every rule over the strings read from the canvas and groups the results.
 *
 * The same string repeated across screens is one issue in many places, not many
 * issues — so identical problems collapse into a single card that remembers
 * every layer it came from.
 */
export function analyse(strings: ScannedString[]): { suggestions: Suggestion[]; places: number } {
  const byIssue = new Map<string, Suggestion>();
  // A label repeated on ten screens only needs analysing once.
  const memo = new Map<string, ReturnType<typeof suggest>>();
  let places = 0;

  for (const item of strings) {
    const key = `${item.contentType}\u0000${item.skipRules.join(",")}\u0000${item.earlyJourney}\u0000${item.text}`;
    let result = memo.get(key);
    if (!result) {
      result = suggest(item.text, item.contentType, item.skipRules, { earlyJourney: item.earlyJourney });
      memo.set(key, result);
    }

    const { findings, corrected } = result;
    if (findings.length === 0) continue;

    const id = `${item.text}\u0000${item.contentType}\u0000${corrected ?? ""}`;
    places += 1;

    const existing = byIssue.get(id);
    if (existing) {
      existing.targets.push(item.target);
      continue;
    }

    byIssue.set(id, {
      id,
      targets: [item.target],
      text: item.text,
      role: item.role,
      source: item.source,
      from: item.from,
      notBold: item.notBold,
      context: item.context,
      reasons: findings
        .map(reasonFor)
        .filter((reason, index, all) => all.findIndex((r) => r.message === reason.message) === index),
      corrected,
      worst: worstOf(findings),
    });
  }

  const suggestions = Array.from(byIssue.values()).sort(
    (a, b) => RANK[b.worst] - RANK[a.worst] || b.targets.length - a.targets.length,
  );

  return { suggestions, places };
}

/**
 * Policy and plan names — "Own Damage Policy", "Platinum Health Plan",
 * "Zero Depreciation Plus", "Single Trip Cover". The guide says to use title
 * case for proper nouns: product names and plans.
 *
 * Two ways a name is recognised:
 *  1. a known qualifier followed by Policy, Plan or Cover. A plain "your plan" or
 *     "health plan" is a common noun and is left alone.
 *  2. a full plan name ACKO sells, written exactly as the plans sheet lists it.
 */
const QUALIFIER = String.raw`(?:platinum|comprehensive|own\s+damage|third[\s-]party|group\s+medical|personal\s+accident|zero\s+depreciation|standard(?=\s+health\b))`;
const MIDDLE = String.raw`(?:(?:health|car|bike|motor|medical|accident|damage)\s+)?`;
export const POLICY_NAME = new RegExp(
  String.raw`(?<![\w-])(?:ACKO\s+)?${QUALIFIER}\s+${MIDDLE}(?:policy|plan|cover)(?![\w-])`,
  "gi",
);

/** Plan names from ACKO's own plans sheet and policy wordings, in their proper form. */
export const NAMED_PLANS = [
  "Zero Depreciation Network Garage",
  "Zero Depreciation Plus",
  "Comprehensive Platinum Lite",
  "Comprehensive Network",
  "Comprehensive Basic",
  "ZD Platinum Lite",
  "ZD Basic",
  "Third Party Pro",
  "Annual Multi Trip Cover",
  "Single Trip Cover",
];
const NAMED_PLAN = new RegExp(
  String.raw`(?<![\w-])(?:${NAMED_PLANS.map((n) => n.replace(/\s+/g, String.raw`\s+`)).join("|")})(?![\w-])`,
  "gi",
);

export interface PolicyName { start: number; end: number; text: string; titled: string }

const titleWord = (word: string) =>
  word === word.toUpperCase() && word.length > 1
    ? word // ACKO and other acronyms stay as typed
    : word.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join("-");

export function findPolicyNames(text: string): PolicyName[] {
  const out: PolicyName[] = [];
  const add = (raw: string, index: number, titled: string) => {
    // "a comprehensive plan", "the most comprehensive plan" — here the word is
    // describing a plan, not naming one.
    if (/\b(?:a|an|any|more|most|very|truly|fully)\s*$/i.test(text.slice(0, index))) return;
    // "a comprehensive network of garages" — a network, not the plan.
    if (/^\s+of\b/i.test(text.slice(index + raw.length))) return;
    if (out.some((o) => index < o.end && index + raw.length > o.start)) return;
    out.push({ start: index, end: index + raw.length, text: raw, titled });
  };
  for (const m of text.matchAll(NAMED_PLAN)) {
    const raw = m[0];
    const canonical = NAMED_PLANS.find((n) => n.toLowerCase() === raw.toLowerCase().replace(/\s+/g, " "))!;
    add(raw, m.index!, canonical);
  }
  for (const m of text.matchAll(POLICY_NAME)) add(m[0], m.index!, m[0].replace(/\S+/g, titleWord));
  return out.sort((a, b) => a.start - b.start);
}

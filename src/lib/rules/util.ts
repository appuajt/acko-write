import type { Category, Finding, Scope, Severity } from "./types";

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Word-boundary matcher. Phrases with spaces still anchor on their outer edges. */
export function phraseRegex(phrase: string): RegExp {
  return new RegExp(`\\b${escapeRegex(phrase)}\\b`, "gi");
}

/** Mirrors the casing of the matched text so replacements don't break a sentence start. */
export function matchCase(matched: string, replacement: string): string {
  if (/[A-Za-z]/.test(matched) && matched === matched.toUpperCase() && matched.length > 1) return replacement.toUpperCase();
  if (matched[0] === matched[0]?.toUpperCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

let counter = 0;
export function resetFindingIds(): void {
  counter = 0;
}

export function makeFinding(input: {
  ruleId: string;
  category: Category;
  severity: Severity;
  message: string;
  guideRef: string;
  start: number;
  end: number;
  text: string;
  suggestion?: string;
  alternative?: string;
  autoFixable?: boolean;
  scope?: Scope;
}): Finding {
  counter += 1;
  return {
    ...input,
    id: `f${counter}`,
    autoFixable: input.autoFixable ?? false,
    scope: input.scope ?? "inline",
  };
}

/** Splits into sentences while keeping each sentence's offset in the original string. */
export function splitSentences(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  const regex = /[^.!?\n]+[.!?]*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const trimmed = match[0].trim();
    if (!trimmed) continue;
    out.push({ text: trimmed, start: match.index + match[0].indexOf(trimmed) });
  }
  return out;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

import type { Suggestion } from "./messages";

/**
 * A ready-to-paste brief for an AI writing tool, built from what the checker
 * already knows. It sends nothing anywhere: the designer copies it and pastes it
 * wherever they choose. It only restates the findings, never adds rules.
 */
export function rewritePrompt(item: Suggestion): string {
  const problems = item.reasons.map((r) => `- ${r.message} (${r.rule})`).join("\n");
  const around = item.context.filter((line) => line && line !== item.text).slice(0, 6);

  return [
    "Rewrite this piece of ACKO product copy (an insurance app). Give 3 options.",
    "",
    `Copy: "${item.text}"`,
    `Treated as: ${item.role}`,
    "",
    "What's wrong with it, from ACKO's content style guide:",
    problems,
    "",
    ...(around.length ? ["Other copy on the same screen, for context:", ...around.map((l) => `- ${l}`), ""] : []),
    "Keep the meaning and every fact (numbers, names, dates) exactly as they are.",
    "Use UK spelling and sentence case. Write in plain, calm language, in the second person.",
    "Fix only the problems listed above; don't make it longer.",
  ].join("\n");
}

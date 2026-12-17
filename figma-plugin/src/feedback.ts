import type { Report } from "./messages";

/**
 * Sending feedback to the team.
 *
 * The plugin posts each report to a small Google Apps Script that adds it to the
 * feedback sheet as a new row. The address and a shared secret are baked in at
 * build time from feedback.config.json; without them, reports are only saved on
 * this machine.
 */
export const FEEDBACK_ON = __WRIGHT_FEEDBACK_URL__ !== "" && __WRIGHT_FEEDBACK_TOKEN__ !== "";

/** A line break or tab would break a row apart in the sheet. */
const flat = (value: string): string => value.replace(/\t/g, " ").replace(/\r?\n/g, " ⏎ ").trim();

/** The sheet's columns, in order: Received, From, Version, Type, Copy, Suggested
 *  fix, Flagged as, Treated as, What's wrong, Their suggestion. */
export function rowOf(report: Report): string[] {
  return [
    report.when,
    report.reporter ?? "",
    report.version ?? "",
    "Wrong flag",
    report.copy,
    report.suggestion ?? "",
    report.reasons.map((reason) => reason.message).join("; "),
    report.treatedAs ? `${report.treatedAs}${report.treatedFrom ? ` (from ${report.treatedFrom})` : ""}` : "",
    report.why,
    report.note,
  ].map(flat);
}

/**
 * Posts reports to the sheet. Returns whether the request left the plugin.
 *
 * Google's script service doesn't answer with the headers a plugin needs in order
 * to read its reply, so the request is sent without reading one ("no-cors"). It
 * can't confirm the row landed, only that nothing stopped it going out.
 */
export async function sendFeedback(reports: Report[]): Promise<boolean> {
  if (!FEEDBACK_ON || reports.length === 0) return false;
  try {
    await fetch(__WRIGHT_FEEDBACK_URL__, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ token: __WRIGHT_FEEDBACK_TOKEN__, rows: reports.map(rowOf) }),
    });
    return true;
  } catch {
    return false;
  }
}

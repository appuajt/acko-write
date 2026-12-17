import type { ContentType, Severity } from "../../src/lib/rules/types";
import type { ClassifySource } from "./classify";

/** Why a string was flagged, and exactly where that rule lives. */
export interface Reason {
  /** What's wrong, in plain words. */
  message: string;
  /** The rule's place in the style guide, e.g. "Grammar and style › Numbers". */
  rule: string;
  /** Whether the rule is in ACKO's style guide, in its push and WhatsApp rules, or a general language check. */
  origin: "guide" | "comms" | "spelling" | "grammar";
}

/** One paragraph inside a text layer — enough to find it again and replace just
 *  that paragraph, leaving the rest of the layer (other bullets) untouched. */
export interface Target {
  nodeId: string;
  start: number;
  end: number;
  /** The characters at [start, end) when scanned, so a stale range is caught. */
  raw: string;
}

/** One card in the panel — an issue, possibly repeated across several layers. */
export interface Suggestion {
  /** Stable key for the issue, independent of how many places it appears in. */
  id: string;
  /** Every paragraph with this exact problem, so one fix can clear them all. */
  targets: Target[];
  text: string;
  /** What kind of copy this was treated as, and how that was worked out. */
  role: string;
  source: ClassifySource;
  /** The component, text style or layer name that decided the role. */
  from?: string;
  /** A name that said "heading" but wasn't bold, so wasn't treated as one. */
  notBold?: string;
  /** The other copy in the same frame, so a string can be judged in place. */
  context: string[];
  reasons: Reason[];
  corrected: string | null;
  worst: Severity;
}

/** A string as read off the canvas, before any rule has looked at it. */
export interface ScannedString {
  target: Target;
  text: string;
  contentType: ContentType;
  role: string;
  source: ClassifySource;
  from?: string;
  notBold?: string;
  context: string[];
  /** Rules already satisfied by something else in the same frame. */
  skipRules: string[];
  /** On a screen from a buying or onboarding journey, where jargon gets explained. */
  earlyJourney: boolean;
}

/** Why someone said a suggestion was wrong. */
export const WRONG_REASONS = [
  "Wrong kind of copy",
  "Bad suggestion",
  "Rule doesn't apply here",
  "Not actually an error",
] as const;

/** A suggestion someone marked "This is wrong", with everything needed to
 *  reproduce it later and turn it into a permanent test. */
export interface Report {
  /** Added by the plugin side when a report is saved: who sent it, and from which build. */
  reporter?: string;
  version?: string;
  /** Lets a report that failed to send be sent later without sending it twice. */
  id?: string;
  sent?: boolean;
  when: string;
  copy: string;
  suggestion: string | null;
  urgency: Severity;
  reasons: Reason[];
  treatedAs: string;
  treatedFrom: string | null;
  notBold: string | null;
  nearby: string[];
  why: string;
  note: string;
}

export type ToUi =
  | {
      kind: "scanned";
      scope: string;
      /** Text nodes read. */
      checked: number;
      strings: ScannedString[];
    }
  | { kind: "applied"; id: string; count: number }
  | { kind: "reports"; reports: Report[] }
  | { kind: "identity"; reporter: string; version: string }
  | { kind: "error"; message: string };

export type ToPlugin =
  | { kind: "scan"; selectionOnly: boolean }
  | { kind: "apply"; id: string; targets: Target[]; text: string }
  | { kind: "reveal"; target: Target }
  | { kind: "open-guide" }
  | { kind: "reports-load" }
  | { kind: "report-add"; report: Report }
  | { kind: "report-sent"; id: string }
  | { kind: "reports-clear" }
  | { kind: "resize"; width: number; height: number };

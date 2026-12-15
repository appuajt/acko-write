export type Severity = "error" | "warning" | "suggestion";

export type ContentType =
  | "generic"
  | "heading"
  | "body"
  | "subtext"
  | "cta"
  | "link"
  | "error"
  | "success"
  | "empty"
  | "loading"
  | "helper"
  | "alert"
  // Other channels, with their own rules: push notification and WhatsApp copy.
  | "pn-title"
  | "pn-body"
  | "wa-header"
  | "wa-body"
  | "wa-cta";

export type Category =
  | "word-choice"
  | "format"
  | "punctuation"
  | "casing"
  | "voice"
  | "cta"
  | "readability"
  | "inclusive"
  | "terminology"
  | "compliance"
  | "state"
  | "spelling"
  | "grammar";

/** "document" findings judge the copy as a whole, so they never highlight a span. */
export type Scope = "inline" | "document";

export interface Finding {
  id: string;
  ruleId: string;
  category: Category;
  severity: Severity;
  message: string;
  guideRef: string;
  scope: Scope;
  start: number;
  end: number;
  text: string;
  /** Replacement for the matched span. Only set when it's safe to splice in. */
  suggestion?: string;
  /** A better version of the whole string, for rules a machine can't fix. */
  alternative?: string;
  autoFixable: boolean;
}

export type CheckFn = (text: string, contentType: ContentType) => Finding[];

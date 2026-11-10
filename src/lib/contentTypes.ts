import type { ContentType } from "./rules/types";

export const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: "generic", label: "Any copy" },
  { value: "heading", label: "Heading" },
  { value: "body", label: "Body" },
  { value: "subtext", label: "Subtext" },
  { value: "cta", label: "Button" },
  { value: "error", label: "Error" },
  { value: "success", label: "Success" },
  { value: "empty", label: "Empty" },
  { value: "loading", label: "Loading" },
  { value: "alert", label: "Nudge" },
  { value: "helper", label: "Helper" },
];

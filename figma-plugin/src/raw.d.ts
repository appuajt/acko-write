declare module "*?raw" {
  const content: string;
  export default content;
}

/** Set at build time from package.json, so feedback says which build it came from. */
declare const __WRIGHT_VERSION__: string;
/** Where feedback goes, and the shared secret the receiving script checks. Both come from
 *  figma-plugin/feedback.config.json at build time. Empty means feedback is not switched on. */
declare const __WRIGHT_FEEDBACK_URL__: string;
declare const __WRIGHT_FEEDBACK_TOKEN__: string;

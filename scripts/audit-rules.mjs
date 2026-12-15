// Checks that every rule which says it comes from ACKO's style guide points at a
// real place on the published site: each part of its "See rule" path has to be a
// heading on the page. Run: npm run audit:rules
//
// docs/content-style-guide-live.txt is the site's text. Refresh it whenever the
// site changes:  curl -sL <site url> and strip the tags.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const norm = (s) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const live = readFileSync("docs/content-style-guide-live.txt", "utf8");
const headings = new Set(
  live.split("\n").map((line) => line.trim()).filter((line) => line && line.length < 70).map(norm),
);

const dir = "src/lib/rules/checks";
const refs = new Map();
for (const file of readdirSync(dir).map((f) => join(dir, f))) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/"((?:[^"\\\n]|\\.)+? > (?:[^"\\\n]|\\.)+)"/g)) {
    const ref = m[1].replace(/\\"/g, '"');
    // Push and WhatsApp rules come from ACKO's comms rules, not the style guide site.
    if (/^(?:Push notifications|WhatsApp)\b/.test(ref)) continue;
    refs.set(ref, [...(refs.get(ref) ?? []), file]);
  }
}

let bad = 0;
for (const [ref, files] of [...refs].sort()) {
  const parts = ref.split(" > ");
  const missing = parts.filter((part) => !headings.has(norm(part)));
  if (missing.length) bad += 1;
  console.log(
    `${missing.length ? "MISSING" : "ok     "}  ${ref}${missing.length ? `\n         not on the site: ${missing.join(" | ")}   (${[...new Set(files)].join(", ")})` : ""}`,
  );
}
console.log(bad ? `\n${bad} path(s) don't match the site.` : `\nAll ${refs.size} paths match headings on the site.`);
process.exit(bad ? 1 : 0);

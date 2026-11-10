// Stress test: runs every Use / Avoid example from the published style guide
// through the rule engine.
//   - A "Use" example is right by definition, so any finding on it is a false alarm.
//   - An "Avoid" example is wrong by definition, so no finding is a miss.
//   - Where an Avoid is flagged, its correction is compared with the paired Use.
// Run: npm run stress          (add --all to list every result, not just problems)
import { readFileSync, mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";

const ROOT = process.cwd();
const OUT = join(mkdtempSync(join(tmpdir(), "wright-stress-")), "engine.cjs");

const rawFiles = {
  name: "raw-files",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?raw$/, "")), namespace: "raw" }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, async (a) => ({ contents: await readFile(a.path, "utf8"), loader: "text" }));
  },
};
await build({
  stdin: { contents: `export { suggest } from "${ROOT}/src/lib/rules/suggest";`, resolveDir: ROOT, loader: "ts" },
  bundle: true, platform: "node", format: "cjs", outfile: OUT, plugins: [rawFiles], logLevel: "error",
});
const { suggest } = createRequire(import.meta.url)(OUT);

const TYPE = {
  headers: "heading", "body-copy": "body", ctas: "cta", "empty-states": "empty", "error-states": "error",
  "success-states": "success", "loading-states": "loading", "alert-cards": "alert", disclosure: "helper",
};
const all = JSON.parse(readFileSync("docs/guide-examples.json", "utf8"));

// Some "examples" describe a situation rather than show copy ("A bottom sheet
// with a full multi-field form"). They can't be run through a copy checker.
const DESCRIPTION = /^(A bottom sheet|Adding a|Leading with|Close or Dismiss|Confirm on destructive|Any emoji in|PAN card number with no|Allow location access with no|Long paragraph lists|NCB, IDV|IDV set at|Placeholder:|"Use" not|Heading: .* Subtext:|Made for young|"[^"]*" on first mention)/;
// A label in front says what kind of copy it is: "Heading: Upload your PAN card".
const LABELLED = { Heading: "heading", Button: "cta", Body: "body", Subtext: "subtext", Helper: "helper" };

const examples = [];
let skipped = 0;
for (let e of all) {
  if (DESCRIPTION.test(e.text)) { skipped += 1; continue; }
  // "(push notification)", "(if officially awarded)": the guide's note about the
  // example, not part of the copy.
  const note = /\s*\((?:push notification|promotional email|if officially awarded)\)$/;
  if (note.test(e.text)) e = { ...e, text: e.text.replace(note, "") };
  const label = /^(Heading|Button|Body|Subtext|Helper):\s*(.*)$/.exec(e.text);
  examples.push(label ? { ...e, text: label[2], as: LABELLED[label[1]] } : e);
}
const showAll = process.argv.includes("--all");

// Pair each Avoid with the Use beside it in the same rule.
const byRule = new Map();
for (const e of examples) {
  const key = `${e.section}|${e.rule}`;
  if (!byRule.has(key)) byRule.set(key, { use: [], avoid: [] });
  byRule.get(key)[e.kind].push(e);
}

// Places where the guide's own "Use" example breaks another rule in the same guide.
// They're kept, with the reason, so the tool isn't bent to match a contradiction.
const exceptions = JSON.parse(readFileSync("docs/stress-exceptions.json", "utf8"));
const excused = new Map(exceptions.map((x) => [x.text, x.reason]));
const guideContradicts = [];

const falseAlarms = [], misses = [], wrongFix = [];
let flagged = 0, exact = 0, avoidTotal = 0, useTotal = 0, pairedFlagged = 0;

for (const { use, avoid } of byRule.values()) {
  for (const e of use) {
    useTotal += 1;
    const r = suggest(e.text, e.as ?? TYPE[e.section] ?? "generic");
    if (!r.findings.length) continue;
    if (excused.has(e.text)) guideContradicts.push({ e, r, why: excused.get(e.text) });
    else falseAlarms.push({ e, r });
  }
  avoid.forEach((e, i) => {
    avoidTotal += 1;
    const r = suggest(e.text, e.as ?? TYPE[e.section] ?? "generic");
    if (!r.findings.length) return misses.push({ e });
    flagged += 1;
    const want = use[i]?.text;
    if (!want) return;
    pairedFlagged += 1;
    const norm = (s) => s.replace(/\s+/g, " ").replace(/[.!]$/, "").trim().toLowerCase();
    if (r.corrected && norm(r.corrected) === norm(want)) exact += 1;
    else wrongFix.push({ e, r, want });
  });
}

const line = (e) => `[${e.section} › ${e.rule}]`;
console.log(`\nFALSE ALARMS — correct copy the tool flagged (${falseAlarms.length} of ${useTotal})`);
for (const { e, r } of falseAlarms) console.log(`  “${e.text}”  ${line(e)}\n      ${r.findings.map((f) => f.message).join(" | ")}`);

console.log(`\nTHE GUIDE CONTRADICTS ITSELF (${guideContradicts.length}) — its own "Use" example breaks another rule in it`);
for (const { e, why } of guideContradicts) console.log(`  “${e.text}”  ${line(e)}\n      ${why}`);

console.log(`\nMISSES — wrong copy the tool did not flag (${misses.length} of ${avoidTotal})`);
for (const { e } of misses) console.log(`  “${e.text}”  ${line(e)}`);

console.log(`\nFLAGGED BUT NOT FIXED LIKE THE GUIDE (${wrongFix.length} of ${pairedFlagged} paired)`);
for (const { e, r, want } of wrongFix) {
  console.log(`  “${e.text}”  ${line(e)}\n      guide says: “${want}”\n      we said:    ${r.corrected ? `“${r.corrected}”` : "(flag only, no rewrite)"}`);
}

console.log(`\nSUMMARY\n  (${skipped} examples skipped: they describe a situation, not copy)
  false alarms:  ${falseAlarms.length} / ${useTotal} correct examples flagged (+ ${guideContradicts.length} where the guide contradicts itself)
  caught:        ${flagged} / ${avoidTotal} wrong examples flagged
  fixed exactly: ${exact} / ${pairedFlagged} flagged examples rewritten to match the guide`);

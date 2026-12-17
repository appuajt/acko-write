// Builds the plugin and packs it into one zip a teammate can unzip and import.
// Run: npm run plugin:package
//
// The zip holds a single folder, "ACKO Wright", with the manifest, the two built
// files Figma needs and a plain-text install guide.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

execFileSync("node", ["build.mjs"], { cwd: join(root, "figma-plugin"), stdio: "inherit" });

const releaseDir = join(root, "release");
const folderName = "ACKO Wright";
const staging = join(releaseDir, "staging");
const folder = join(staging, folderName);
rmSync(staging, { recursive: true, force: true });
mkdirSync(join(folder, "dist"), { recursive: true });

cpSync(join(root, "figma-plugin/manifest.json"), join(folder, "manifest.json"));
cpSync(join(root, "figma-plugin/dist/code.js"), join(folder, "dist/code.js"));
cpSync(join(root, "figma-plugin/dist/ui.html"), join(folder, "dist/ui.html"));

const feedbackOn = (() => {
  try {
    const config = JSON.parse(readFileSync(join(root, "figma-plugin/feedback.config.json"), "utf8"));
    return Boolean(config.endpoint && config.token);
  } catch {
    return false;
  }
})();

writeFileSync(
  join(folder, "READ ME FIRST.txt"),
  `ACKO Wright, version ${version}
===============================

A Figma plugin that checks product copy against ACKO's content style guide.
It reads the text layers you select (or the whole page), flags what breaks the
guide, and offers a fix you can apply with one click.


INSTALL (once, about a minute)
------------------------------
You need the Figma DESKTOP app. Plugins from a file can't be added in the browser.

1. Unzip this and keep the "ACKO Wright" folder somewhere permanent, such as
   Documents. Figma reads the plugin from this folder every time you run it.
2. In Figma, open any file and choose:
   Plugins > Development > Import plugin from manifest...
3. Pick the file called manifest.json inside the "ACKO Wright" folder.

To run it: Plugins > Development > ACKO Wright.


USE IT
------
- Select a frame or some layers, then press "Check selection". Or choose the
  "Whole page" tab and press "Check whole page".
- Red is Must fix, amber is Worth a look, purple is Could be better. Click a
  count at the top to jump to those cards.
- "Fix" changes the text in your file. "See rule" shows which part of the guide
  the rule comes from, and how the plugin read the text (heading, body, button).


WHAT IT DOES NOT DO
-------------------
- It checks wording and formatting, not meaning or tone. A line can pass every
  check and still be the wrong thing to say.
- It guesses whether text is a heading, subtext, body or button from layer names,
  text styles, and where it sits. If it guesses wrong, "See rule" shows what it
  assumed. Naming layers clearly ("Heading", "Subtext", "Button") helps.
- Push notification and WhatsApp frames are skipped for now.


TELL US WHEN IT'S WRONG (this is how it gets better)
----------------------------------------------------
On any card, press "This is wrong", pick what's wrong, say what it should do
instead (a better rewrite, a missing rule, a word to add), and press "Send
feedback". It goes straight to the team. If you're offline, it's kept and sent
the next time the plugin opens.


PRIVACY
-------
The plugin can contact one address only: ACKO's own feedback form, which is a
Google Apps Script feeding a sheet the team owns. It does this only when you press
"Send feedback", and it sends the copy on that card, your suggestion, and your
Figma name. Nothing else leaves Figma, and nothing you check is sent anywhere.


UPDATING
--------
When a new version arrives, replace the "ACKO Wright" folder with the new one in
the same place and run the plugin again. You don't need to import it again.
The version number is at the bottom of the panel.
`,
);

mkdirSync(releaseDir, { recursive: true });
const zip = join(releaseDir, `ACKO-Wright-v${version}.zip`);
rmSync(zip, { force: true });
execFileSync("zip", ["-qr", zip, folderName], { cwd: staging });
rmSync(staging, { recursive: true, force: true });

console.log(`\nPacked ${zip}`);
if (!feedbackOn) {
  console.log(
    "\nWARNING: sending feedback is NOT switched on in this build. Deploy the feedback script, " +
      "put its address in figma-plugin/feedback.config.json, and package again.\n" +
      "Until then teammates can press Send feedback, but it is only saved on their computer.",
  );
}

# How feedback reaches you, and how it gets into the plugin

## The flow

1. A teammate presses **This is wrong** on a card, says what's wrong, adds their
   suggestion and presses **Send feedback**.
2. The plugin posts it to a small Google Apps Script you own, which adds it as a new
   row to the **Feedback** tab of the *ACKO Wright: feedback inbox* sheet. The row
   carries their name and the plugin version. Nobody copies or pastes anything.
3. You (or whoever reviews) read the row and set **Status** in column K.
4. Rows marked **Good: add it** go into the next version. See "Adding approved
   feedback" below.

If sending fails (offline, or Google is unreachable), the report stays saved in the
plugin and is sent the next time it opens.

## One-time setup: switching sending on

The plugin can only send once it has the script's address. This takes about five
minutes and needs you, because the script runs under your Google account.

1. Open the **ACKO Wright: feedback inbox** sheet.
2. **Extensions > Apps Script.** Delete whatever is in the editor.
3. Open `release/feedback-endpoint.gs` (it has your secret filled in), copy
   everything, and paste it into the editor. Save.
4. **Deploy > New deployment.** Click the gear and pick **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Press **Deploy** and approve the permissions it asks for.
5. Copy the **Web app URL** (it ends in `/exec`).
6. Put it in `figma-plugin/feedback.config.json` as `"endpoint"`, or give it to
   Claude to do. Then run `npm run plugin:package` and send teammates the new zip.

To check it's alive, open the URL in a browser. It should say
`"ACKO Wright feedback endpoint is running."`

### Why "Anyone"

A plugin can't sign in to Google, so the address has to accept requests without a
login. What protects it is a long secret that the plugin sends with every report and
the script checks (`TOKEN` in the script, `token` in `feedback.config.json`). A wrong
or missing secret is refused. It writes only to the Feedback tab, caps what it
accepts, and refuses to treat anything as a formula.

If the secret ever leaks, generate a new one: change it in both places, redeploy
the script (**Deploy > Manage deployments > edit > New version**) and send teammates
a new zip.

### What leaves Figma

Only when someone presses Send feedback: the copy on that card, the suggestion they
typed, the rule that flagged it, their Figma name and the plugin version. It goes to
a Google Apps Script in ACKO's own Google Workspace. Worth a word with IT before
rollout, because it's the first time the plugin contacts anything outside Figma.

## Reviewing

Open the **Feedback** tab. Each row is one report. Set **Status**:

| Status | Meaning |
|---|---|
| Good: add it | The point is right. Goes into the next version. |
| Needs discussion | Unclear whether the plugin should change. |
| Not now | Fair, but not for this version. |
| Already covered | The plugin or the style guide already settles it. |
| Added | Done. Fill in **Decision** and **Added in version**. |

The **Summary** tab counts rows by status and by reason.

## Adding approved feedback

Tell Claude: *"Process the approved feedback."* It will read every row marked
**Good: add it** and, for each one:

- a word the spell checker doesn't know: add it to `src/lib/rules/acko-dictionary.txt`
- a false alarm: fix the rule, and add the case to `docs/stress-lookalikes.json` so it
  can't come back
- a missed issue or a rule idea: write the check, with a test, and say which part of
  the style guide it comes from. It won't invent a rule the guide doesn't have, so
  anything the guide is silent on comes back to you as a question
- a wrong suggestion: fix the rewrite, and add a test

Then it runs the whole test suite, bumps the version, sets the rows to **Added** with
the version, and packages a new zip.

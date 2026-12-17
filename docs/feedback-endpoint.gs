/**
 * ACKO Wright: feedback endpoint.
 *
 * Receives feedback sent from the plugin and adds each report to the Feedback tab
 * of this spreadsheet as a new row. Columns A to J: Received, From, Version, Type,
 * Copy, Suggested fix, Flagged as, Treated as, What's wrong, Their suggestion.
 * Columns K to M (Status, Decision, Added in version) are for the reviewer.
 *
 * Setup is in docs/FEEDBACK.md. Replace the placeholder below with the token from
 * figma-plugin/feedback.config.json before deploying.
 */
const TOKEN = "PASTE_TOKEN_HERE";
const TAB = "Feedback";
const COLUMNS = 10;
const MAX_ROWS_PER_REQUEST = 50;
const MAX_CELL_LENGTH = 2000;

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== TOKEN) return reply({ ok: false, error: "not allowed" });

    const sheet = SpreadsheetApp.getActive().getSheetByName(TAB);
    if (!sheet) return reply({ ok: false, error: "no Feedback tab" });

    const rows = (body.rows || []).slice(0, MAX_ROWS_PER_REQUEST).map(function (row) {
      const cells = row.slice(0, COLUMNS).map(clean);
      while (cells.length < COLUMNS) cells.push("");
      return cells;
    });

    // Two reports arriving together must not write to the same row.
    lock.waitLock(10000);
    if (rows.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, COLUMNS).setValues(rows);
    }
    return reply({ ok: true, added: rows.length });
  } catch (error) {
    return reply({ ok: false, error: String(error) });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignored) {}
  }
}

/** Opening the web address in a browser should say it's alive. */
function doGet() {
  return reply({ ok: true, message: "ACKO Wright feedback endpoint is running." });
}

/** A cell starting with = + - or @ would be read as a formula. */
function clean(value) {
  const text = String(value == null ? "" : value).slice(0, MAX_CELL_LENGTH);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function reply(object) {
  return ContentService.createTextOutput(JSON.stringify(object)).setMimeType(ContentService.MimeType.JSON);
}

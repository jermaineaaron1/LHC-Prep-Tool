'use strict';
// Harness for three features still wired to the retired Apps Script backend,
// found in a review on 2026-12-01. The page carries a stand-in for
// google.script.run (the "Supabase bridge" near the top), so a call to the old
// backend no longer rejects: it answers, in the bridge's shape -- which is not
// always the shape the caller reads, and is sometimes only a stub.
//
// WHAT WAS BROKEN
//   - A roster cell's menu (the caret on every duty cell) listed its history
//     as "Empty", "Empty", undated. The bridge hands back roster_changes rows
//     (new_value, changed_at); the menu read the old backend's value and
//     timestamp. Clicking an entry put it back in the cell -- for anyone, PIC
//     or not, with no Undo -- which went unnoticed only because every entry
//     was empty.
//   - The Songbook's "Load as text" for a Google Doc showed an empty box, and
//     the printed songbook left Google Docs out: getDocAsText was a stub that
//     answered ''.
//   - Add Media's Upload File sent every document and picture to Google
//     Drive through the stub, which answers "not available": each upload
//     ended in "Drive upload failed". A .txt, which the picker offers, was
//     taken for a video.
//
// USAGE
//   node tools/gas-leftovers-harness.js [path/to/Index.html] [--expect-broken]
// --expect-broken is the negative control (`git show d50ef33:Index.html > x`).

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const raw = fs.readFileSync(INDEX, 'utf8');
const lines = raw.split('\n').map(l => l.replace(/\r$/, ''));

const results = [];
function check(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  const r = { label, ok: a === e };
  results.push(r);
  console.log((r.ok ? '  ok    ' : '  FAIL  ') + label);
  if (!r.ok) console.log('        got      ' + a + '\n        expected ' + e);
}
function truthy(label, v) { check(label, !!v, true); }

function block(startIdx) {
  let depth = 0, started = false;
  const out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{' || ch === '[') { depth++; started = true; }
      else if (ch === '}' || ch === ']') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced block at line ' + (startIdx + 1));
}
const engineAt = lines.findIndex(l => /^  var RosterEngine = \{/.test(l));
function member(name) {
  const re = new RegExp('^    ' + name + ':\\s*');
  const i = lines.findIndex((l, k) => k > engineAt && re.test(l));
  return i < 0 ? null : block(i).replace(/,\s*$/, '');
}

// ---------------------------------------------------------------- the roster slice
const MEMBERS = ['escapeHtml', '_enDateOf', '_tmVal', '_tmChangeAt', '_cellHistEntries', '_cellHistHtml', '_bindCellHist',
  '_restoreCellValue', '_mirrorLiturgist'];
const missing = [], parts = [];
MEMBERS.forEach(m => { const t = member(m); if (t) parts.push(t); else missing.push(m); });
let R = null;
try {
  const src =
    'var STATE = { picMode: false, rosterYear: 2026, rosterMonth: 11, rosterEdits: new Map(), rosterPendingCells: new Set(), rosterCellTimestamps: new Map() };\n' +
    'var undo = [];\n' +
    'function _rPushUndo(key, oldVal, newVal, oldPending, newPending) { undo.push([key, oldVal, newVal, oldPending, newPending]); }\n' +
    'function _autoFillRoleApplies(role, team) { return role === "communion1" && team === "traditional"; }\n' +
    'var R = {\n' + parts.join(',\n') + ',\n' +
    '  _ddCell: null, closeCellDropdown: function() { this._ddCell = null; },\n' +
    '  _updateConfirmPendingButton: function() {}, markUnsaved: function() { this.__unsaved = (this.__unsaved || 0) + 1; }, render: function() { this.__renders = (this.__renders || 0) + 1; }\n' +
    '};\nR.__STATE = STATE; R.__undo = undo;\nreturn R;';
  R = new Function(src)();
} catch (e) { console.error('could not build the RosterEngine slice: ' + e.message); }
const call = (n, ...a) => { if (!R || typeof R[n] !== 'function') return undefined; try { return R[n](...a); } catch (e) { return 'THREW ' + e.message; } };
console.log('Extracted from ' + path.basename(INDEX) + (missing.length ? ' -- missing: ' + missing.join(', ') : ' -- everything found') + '\n');

const row = (old_value, new_value, changed_at, year, changed_by) => ({ role_id: 'usher2', service_date: 'Dec 20', old_value, new_value, changed_at, year: year === undefined ? 2026 : year, changed_by: changed_by || null });
const ROWS = [
  row('', 'Ann Early', '2026-08-10T10:00:00Z', null),
  row('Ann Early', 'Ben Second', '2026-10-18T10:00:00Z', 2026, 'Pic One'),
  row('Ben Second', 'Cy Now', '2026-11-20T10:00:00Z', 2026, 'Pic Two'),
  row('Old Year', 'Dee Last Year', '2025-12-01T10:00:00Z', 2025),
  row('', 'Eve Undated Last Year', '2025-11-30T10:00:00Z', null)
];

console.log('a cell\'s history, read from roster_changes as the table writes it');
const ent = call('_cellHistEntries', ROWS, 2026) || [];
check('each name it was given, newest first, with when and by whom; other years left out',
  Array.isArray(ent) ? ent.map(e => [e.value, e.timestamp.slice(0, 10), e.who]) : ent,
  [['Cy Now', '2026-11-20', 'Pic Two'], ['Ben Second', '2026-10-18', 'Pic One'], ['Ann Early', '2026-08-10', '']]);
check('  the name before the first logged change comes last, marked as before',
  (call('_cellHistEntries', [row('Zed Before', 'Cy Now', '2026-11-20T10:00:00Z')], 2026) || []).map(e => [e.value, !!e.before]),
  [['Cy Now', false], ['Zed Before', true]]);
check('  a blank is never a value, and a name twice in a row is once',
  (call('_cellHistEntries', [row('-', '__BLANK__', '2026-11-01T00:00:00Z'), row('', 'Cy Now', '2026-11-02T00:00:00Z'), row('Cy Now', 'Cy Now', '2026-11-03T00:00:00Z')], 2026) || []).map(e => e.value),
  ['Cy Now']);
check('  nothing logged: nothing listed', call('_cellHistEntries', [], 2026), []);

console.log('\nthe menu\'s list: who may put a name back');
R && (R.__STATE.rosterEdits.set('usher2__Dec_20', 'Cy Now'));
const td = { getAttribute: k => ({ 'data-key': 'usher2__Dec_20', 'data-role': 'usher2' })[k] || null };
const ENT2 = [{ value: 'Cy Now', timestamp: '2026-11-20T10:00:00Z', who: 'Pic Two' }, { value: 'Ben <b>Second</b>', timestamp: '', who: '' }, { value: 'Cy Now', timestamp: '2026-10-01T10:00:00Z', who: '' }];
const html0 = call('_cellHistHtml', ENT2, td) || '';
check('not signed in as a PIC: names shown, none a button', [(html0.match(/class="cell-dd-history-item"/g) || []).length, /can-set/.test(html0)], [3, false]);
check('  the name the cell holds says "now", once', (html0.match(/cell-dd-history-now/g) || []).length, 1);
truthy('  names are escaped', /Ben &lt;b&gt;Second&lt;\/b&gt;/.test(html0) && !/<b>Second<\/b>/.test(html0));
R && (R.__STATE.picMode = true);
const html1 = call('_cellHistHtml', ENT2, td) || '';
check('a PIC: every OTHER name is a button', (html1.match(/can-set/g) || []).length, 1);
check('nothing logged says so', /No changes logged/.test(call('_cellHistHtml', [], td) || ''), true);

console.log('\nputting a name back is a PIC\'s edit like any other');
if (R) { R.__STATE.picMode = false; R.__undo.length = 0; }
call('_restoreCellValue', td, 'Ben Second');
check('not a PIC: nothing changes', [R && R.__STATE.rosterEdits.get('usher2__Dec_20'), R && R.__undo.length], ['Cy Now', 0]);
if (R) R.__STATE.picMode = true;
call('_restoreCellValue', td, 'Ben Second');
check('a PIC: the name goes back, pending, as one Undo step, unsaved',
  [R.__STATE.rosterEdits.get('usher2__Dec_20'), R.__STATE.rosterPendingCells.has('usher2__Dec_20'), R.__undo, R.__unsaved],
  ['Ben Second', true, [['usher2__Dec_20', 'Cy Now', 'Ben Second', false, true]], 1]);
if (R) {
  R.__undo.length = 0;
  R.__STATE.rosterEdits.set('liturgist__Dec_20', 'Ann Early');
  R.__STATE.rosterEdits.set('communion1__Dec_20', 'Ann Early');
  R.__STATE.rosterEdits.set('service_type__Dec_20', 'Traditional');
}
const litTd = { getAttribute: k => ({ 'data-key': 'liturgist__Dec_20', 'data-role': 'liturgist' })[k] || null };
call('_restoreCellValue', litTd, 'Ben Second');
check('  a Liturgist put back carries Communion Assistant 1 with it, as a pick does',
  [R.__STATE.rosterEdits.get('communion1__Dec_20'), R.__undo.map(u => u[0])], ['Ben Second', ['liturgist__Dec_20', 'communion1__Dec_20']]);

console.log('\nthe wiring');
const dd = member('showCellDropdown') || '';
truthy('the cell menu reads the log itself, not through the Apps Script bridge',
  /SBQ_ROSTER\.getCellLog\(roleId, dateStr\)/.test(dd) && !/callGAS\('getRosterHistory'/.test(dd) &&
  /self\._cellHistHtml\(self\._cellHistEntries\(rows, STATE\.rosterYear\), td\)/.test(dd) && /self\._bindCellHist\(histEl\)/.test(dd));
truthy('  and draws nothing over a menu that has moved to another cell', /if \(self\._ddCell !== td\) return;/.test(dd));
const ctx = member('showContextMenu') || '';
truthy('the right-click menu (not reached today) reads it the same way', /SBQ_ROSTER\.getCellLog/.test(ctx) && !/callGAS\('getRosterHistory'/.test(ctx) && /if \(!STATE\.picMode\) return;/.test(ctx));
const ed = member('editCell') || '';
truthy('a pick in the cell keeps the Liturgist mirror through the same method', /var cascadeFired = self\._mirrorLiturgist\(key, roleId, oldVal, newValue, timestamp\);/.test(ed));
const log = (raw.match(/  getCellLog: function\(roleId, date\) \{[\s\S]*?\n  \},/) || [''])[0];
truthy('getCellLog reads one cell, newest first, with who changed it',
  /\.eq\('role_id', roleId\)\.eq\('service_date', date\)/.test(log) && /changed_by/.test(log) && /\.order\('changed_at', \{ ascending: false \}\)/.test(log));

// ---------------------------------------------------------------- a Google Doc's text
console.log('\na Google Doc\'s text, through /api/google-doc and the Word reader');
const gStart = lines.findIndex(l => /^      getDocAsText: async function\(url\) \{/.test(l));
const gSrc = gStart < 0 ? null : block(gStart).replace(/,\s*$/, '');
let getDocAsText = null;
const net = { asked: [], reply: null };
const winStub = { WO: { docxParas: buf => Promise.resolve([{ text: 'Verse 1' }, { text: '' }, { text: 'Amazing grace ' + buf.byteLength }]) } };
try {
  getDocAsText = gSrc && new Function('window', 'fetch', 'return ({' + gSrc + '}).getDocAsText;')(winStub, function(u) { net.asked.push(u); return Promise.resolve(net.reply); });
} catch (e) { getDocAsText = null; }
(async () => {
  if (getDocAsText) {
    net.reply = { ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)), json: () => Promise.resolve({}) };
    const ok = await getDocAsText('https://docs.google.com/document/d/1AbcdEfghIjklMnopQrstUvwx/edit?usp=sharing');
    check('a shared document comes back as its lines', [ok, net.asked], [{ success: true, text: 'Verse 1\n\nAmazing grace 4' }, ['/api/google-doc?id=1AbcdEfghIjklMnopQrstUvwx']]);
    net.reply = { ok: false, status: 403, json: () => Promise.resolve({ error: 'Google would not hand this document over.' }) };
    check('  a private one says what the route said', await getDocAsText('https://docs.google.com/document/d/1AbcdEfghIjklMnopQrstUvwx/edit'),
      { success: false, error: 'Google would not hand this document over.' });
    net.asked.length = 0;
    check('  something not a Google Doc is not fetched', [await getDocAsText('https://example.com/x'), net.asked.length], [{ success: false, error: 'That is not a Google Doc.' }, 0]);
  } else check('getDocAsText reads the document', 'stub or missing', 'implemented');
  truthy('the stub that answered nothing is gone', !/getDocAsText:\s+async function\(\) \{ return ''; \}/.test(raw));

  // -------------------------------------------------------------- Add Media
  console.log('\nAdd Media: a document goes where every other upload goes');
  const sm = (raw.match(/  function saveMediaAdd\(\) \{[\s\S]*?\n  \}\r?\n/) || [''])[0];
  truthy('no upload to Google Drive through the stub', !/uploadFileToDrive/.test(sm));
  truthy('  a document or picture to the app\'s storage, a copy of its own: an order\'s documents, or the song library\'s',
    /var docFolder = mediaAddState\.context === 'worshipOrder' \? 'orders\/documents' : 'song-docs';/.test(sm) &&
    /uploadToSupabase\(file, docFolder\)\.then/.test(sm) && /storageProvider: 'supabase'/.test(sm));
  truthy('  a .txt is a document, not a video', /mimeType\.startsWith\('text\/'\)/.test(sm) && /txt/.test((sm.match(/\/\\\.\(pdf\|docx\?\|txt[^/]*\/i/) || [''])[0]));
  truthy('  audio and video still go to orders/media', /\} else if \(!isDoc && typeof uploadToSupabase === 'function'\) \{/.test(sm) && /uploadToSupabase\(file, 'orders\/media', \{ once: true \}\)/.test(sm));

  const failed = results.filter(r => !r.ok).length;
  console.log('\n' + (results.length - failed) + ' passed, ' + failed + ' failed');
  if (EXPECT_BROKEN) {
    console.log(failed ? 'negative control: failed as expected' : 'negative control: everything PASSED against source expected to be broken');
    process.exit(failed ? 0 : 1);
  }
  process.exit(failed ? 1 : 0);
})();

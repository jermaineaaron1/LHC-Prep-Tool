'use strict';
// Harness for the roster's team message: one duty, each date it is served,
// and who is on it, sent on WhatsApp.
//
// WHY THIS EXISTS
// Asked for on 2026-12-01, with the format written out:
//
//     Communion Assistants
//
//     6th Sept 2026
//     Ada, Ben, Cy
//
//     20th Sept 2026
//     Dee, Eli and Fay

// (the names here are made up; the operator's were real)
//
// for every duty, the duties with a slot per person (Ushers, Scripture
// Readers, Communion Assistants, Altar Guild) as one list, and "the latest
// change" shown in it.
//
// WHAT IS EASY TO GET WRONG
//   - A change is NET over the window: who the date had before its first
//     change against who it has now. Two slots trading names, or a swap undone,
//     is no change; a date nobody was on before is newly rostered, not changed.
//   - roster_changes rows from before month/year were logged have no year:
//     the year is the one nearest the day of the change.
//   - December to January crosses a year, and the Watchnight ("Dec 31 PM")
//     is its own service after that morning's.
//   - The message must say what the screen says: this device's unsaved edits
//     are laid over the database, and count as changes made now.
//   - "13th", not "13rd"; "Sept", "June", "July", as the church writes them.
//
// USAGE
//   node tools/roster-team-message-harness.js [path/to/Index.html] [--expect-broken]
// --expect-broken is the negative control (`git show bc027de:Index.html > x`).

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

// ---------------------------------------------------------------- slicing
const engineAt = lines.findIndex(l => /^  var RosterEngine = \{/.test(l));
if (engineAt < 0) { console.error('RosterEngine not found'); process.exit(1); }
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
function member(name) {
  const re = new RegExp('^    ' + name + ':\\s*');
  const i = lines.findIndex((l, k) => k > engineAt && re.test(l));
  return i < 0 ? null : block(i).replace(/,\s*$/, '');
}
function top(re) {
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) return null;
  return /[{\[]/.test(lines[i]) && !/;\s*$/.test(lines[i]) ? block(i) : lines[i];
}

const MEMBERS = ['MONTHS', 'MONTHS_SHORT', 'SEASONS', 'DEFAULT_COLORS', 'ROLES', 'MOBILE_MULTI_PERSON_GROUPS', 'MOBILE_MULTI_PERSON_LABELS',
  'escapeHtml', '_roleWord', 'calculateEaster', 'getSpecialDays', 'getServiceDays', 'getDefaultDayText', '_enDateOf', '_enLitMonth', '_enWaHtml',
  '_tmGroups', '_TM_FROM_CAT', '_tmVal', '_tmDate', '_tmJoin', '_tmPeople', '_tmChangeAt', '_tmDayNames', '_tmMessage', '_tmOverlay', '_tmLocal'];
const missing = [], parts = [];
MEMBERS.forEach(m => { const t = member(m); if (t) parts.push(t); else missing.push(m); });
const decls = [top(/^  var _nameNorm = /), top(/^  var _PAIR_SEP = /), top(/^  function splitCellPeople\(/), top(/^  var _re = \{/)];
if (decls.some(d => !d)) { console.error('module helpers not found'); process.exit(1); }

const win = { LHC_addressedName: (r, v) => (r === 'preacher' && v === 'Ada Example') ? 'Sis Ada Example' : v };
let R = null;
try {
  const src = decls.join('\n') + '\n' +
    'var STATE = { rosterYear: 2026, rosterMonth: 11, rosterEdits: new Map(), rosterOriginalValues: new Map(), rosterPendingCells: new Set() };\n' +
    'var R = {\n' + parts.join(',\n') + '\n};\nR.__STATE = STATE;\nreturn R;';
  R = new Function('window', src)(win);
} catch (e) { console.error('could not build the RosterEngine slice: ' + e.message); }
const has = n => !!(R && typeof R[n] === 'function');
const call = (n, ...a) => { if (!has(n)) return undefined; try { return R[n](...a); } catch (e) { return 'THREW ' + e.message; } };
console.log('Extracted from ' + path.basename(INDEX) + (missing.length ? ' -- missing: ' + missing.join(', ') : ' -- everything found') + '\n');

const groups = call('_tmGroups') || [];
const G = k => (Array.isArray(groups) ? groups : []).filter(g => g.key === k)[0];
const row = (role_id, service_date, value, month, year, pending) => ({ role_id, service_date, value, month, year: year || 2026, pending_confirmation: !!pending });
const chg = (role_id, service_date, old_value, new_value, changed_at, year, month) => ({ role_id, service_date, old_value, new_value, changed_at, year: year === undefined ? 2026 : year, month: month === undefined ? null : month });
const NOW = Date.parse('2026-12-01T09:00:00Z');
const DAY = 86400000;
const msg = (key, rows, changes, opts) => {
  const r = call('_tmMessage', G(key), rows, changes || [], Object.assign({ from: { y: 2026, m: 8 }, months: 2, since: 0 }, opts || {}));
  return r && typeof r === 'object' ? r : { text: String(r) };
};

// ---------------------------------------------------------------- duties
console.log('every duty, the numbered slots of one duty together');
check('the groups, in the roster\'s order',
  (Array.isArray(groups) ? groups : []).map(g => g.key + ':' + g.roles.length),
  ['preacher:1', 'liturgist:1', 'ushers:2', 'readers:2', 'communion:3', 'altar:2', 'pianist:1', 'guitarist:1', 'bassist:1', 'drummer:1',
    'singers:4', 'lcd:1', 'streaming:1', 'pa:1', 'ssteachers:3', 'flowerarrangement:1']);
check('  named as the team is', ['ushers', 'readers', 'communion', 'altar', 'lcd', 'preacher'].map(k => G(k) && G(k).label),
  ['Ushers', 'Scripture Readers', 'Communion Assistants', 'Altar Guild', 'LCD Operator', 'Preacher']);
truthy('  each By Duty category reaches a group', R && R._TM_FROM_CAT && ['usher', 'reader', 'singer', 'sundayschool', 'livestream'].every(c => G(R._TM_FROM_CAT[c])) &&
  ['communion', 'altar', 'preacher', 'lcd', 'pa'].every(c => G(c)));

console.log('\na date as the church writes one');
const D = (y, m, d) => call('_tmDate', { y, m, d });
check('6th Sept, 1st, 2nd, 3rd, 11th-13th, 21st-23rd, 31st',
  [D(2026, 8, 6), D(2026, 5, 1), D(2026, 6, 2), D(2026, 7, 3), D(2026, 0, 11), D(2026, 0, 12), D(2026, 0, 13), D(2026, 1, 21), D(2026, 2, 22), D(2026, 3, 23), D(2026, 11, 31)],
  ['6th Sept 2026', '1st June 2026', '2nd July 2026', '3rd Aug 2026', '11th Jan 2026', '12th Jan 2026', '13th Jan 2026', '21st Feb 2026', '22nd Mar 2026', '23rd Apr 2026', '31st Dec 2026']);
check('names joined with commas and a final "and"', [call('_tmJoin', ['Ada']), call('_tmJoin', ['Ada', 'Ben']), call('_tmJoin', ['Ada', 'Ben', 'Cy'])],
  ['Ada', 'Ada and Ben', 'Ada, Ben and Cy']);

// ---------------------------------------------------------------- the message
console.log('\nthe message, in the format asked for');
const COMM = [
  row('communion1', 'Sep 6', 'Ada Example', 8), row('communion2', 'Sep 6', 'Ben Sample', 8), row('communion3', 'Sep 6', 'Cy Test', 8),
  row('communion1', 'Sep 20', 'Dee Demo', 8), row('communion2', 'Sep 20', 'Eli Trial', 8), row('communion3', 'Sep 20', 'Fay Mock', 8),
  row('communion1', 'Oct 4', 'Dee Demo', 9), row('communion2', 'Oct 4', 'Ada Example', 9), row('communion3', 'Oct 4', 'Gus Probe', 9),
  row('communion1', 'Oct 18', 'Hal Pilot', 9), row('communion2', 'Oct 18', '__BLANK__', 9), row('communion3', 'Oct 18', 'Ivy Draft', 9),
  row('communion1', 'Sep 13', '-', 8), row('communion2', 'Sep 13', '', 8),
  row('communion1', 'Nov 1', 'Out Of Range', 10), row('usher1', 'Sep 6', 'Not Communion', 8),
  row('communion1', 'Sep 27', 'Wrong Year', 8, 2025)
];
const base = msg('communion', COMM);
check('heading, then each date and its names, earliest first', base.text.split('\n'), [
  '*Communion Assistants*', '',
  '*6th Sept 2026*', 'Ada Example, Ben Sample and Cy Test', '',
  '*20th Sept 2026*', 'Dee Demo, Eli Trial and Fay Mock', '',
  '*4th Oct 2026*', 'Dee Demo, Ada Example and Gus Probe', '',
  '*18th Oct 2026*', 'Hal Pilot and Ivy Draft']);
check('  a date with nobody on the duty, another duty, another month and another year left out', base.dates, 4);
check('  nobody on the duty at all: no message', msg('communion', COMM, [], { from: { y: 2026, m: 0 }, months: 1 }), { text: '', dates: 0, pending: 0, changed: 0 });

console.log('\nScripture Readers and Ushers are one list each');
const READ = [row('reader1', 'Sep 6', 'Ada Example', 8), row('reader2', 'Sep 6', 'Ben Sample', 8), row('reader2', 'Sep 20', 'Cy Test', 8)];
check('both readers on one line, a date with one reader too', msg('readers', READ).text.split('\n'),
  ['*Scripture Readers*', '', '*6th Sept 2026*', 'Ada Example and Ben Sample', '', '*20th Sept 2026*', 'Cy Test']);
const USH = [row('usher1', 'Sep 6', 'Ada Example / Ben Sample', 8), row('usher2', 'Sep 6', 'ada  example', 8)];
check('  a lead and a trainee are two people, and a name twice is once', msg('ushers', USH).text.split('\n').slice(3), ['Ada Example and Ben Sample']);
check('  a preacher addressed as the roster addresses them; a note on its own line kept on the line',
  msg('preacher', [row('preacher', 'Sep 6', 'Ada Example', 8), row('preacher', 'Sep 13', 'Rev Ben Sample\n(W/ Rev Cy Test)', 8)]).text.split('\n').filter((l, i) => i === 3 || i === 6),
  ['Sis Ada Example', 'Rev Ben Sample (W/ Rev Cy Test)']);

console.log('\nthe latest changes, marked under their date');
const SINCE = NOW - 14 * DAY;
const at = d => new Date(NOW - d * DAY).toISOString();
const CH = [
  // Sep 20: Bo was on, then Eli in his place.
  chg('communion2', 'Sep 20', 'Bo Former', 'Eli Trial', at(3)),
  // Oct 4: the two slots traded names -- nobody new.
  chg('communion1', 'Oct 4', 'Ada Example', 'Dee Demo', at(2)), chg('communion2', 'Oct 4', 'Dee Demo', 'Ada Example', at(2)),
  // Sep 6: a replacement a month ago, outside the window.
  chg('communion3', 'Sep 6', 'Old Name', 'Cy Test', at(30))
];
const marked = msg('communion', COMM, CH, { since: SINCE });
check('a replacement says who is in, in place of whom', marked.text.split('\n').slice(5, 8),
  ['*20th Sept 2026*', 'Dee Demo, Eli Trial and Fay Mock', '_Updated: Eli Trial in place of Bo Former_']);
check('  a swap between slots and a change outside the window are not marked', [marked.changed, /Old Name|Updated: Dee|Updated: Ada/.test(marked.text)], [1, false]);
check('  "do not mark changes" marks none', msg('communion', COMM, CH, { since: 0 }).changed, 0);
const undone = msg('communion', COMM, [chg('communion1', 'Sep 6', 'Ada Example', 'Zed Other', at(5)), chg('communion1', 'Sep 6', 'Zed Other', 'Ada Example', at(4))], { since: SINCE });
check('  a change undone is no change', undone.changed, 0);
const fresh = msg('communion', COMM, [chg('communion1', 'Oct 18', '', 'Hal Pilot', at(2)), chg('communion3', 'Oct 18', '__BLANK__', 'Ivy Draft', at(2))], { since: SINCE });
check('  a date nobody was on before is newly rostered, not changed', fresh.changed, 0);
const added = msg('communion', COMM, [chg('communion3', 'Oct 18', '', 'Ivy Draft', at(1))], { since: SINCE });
check('  a name put into a date that had people is "added"', added.text.split('\n').slice(-1), ['_Updated: Ivy Draft added_']);
const two = msg('communion', COMM, [chg('communion1', 'Sep 20', 'Al One', 'Dee Demo', at(6)), chg('communion3', 'Sep 20', 'Bo Two', 'Fay Mock', at(6))], { since: SINCE });
check('  two replaced at once', two.text.split('\n')[7], '_Updated: Dee Demo and Fay Mock in place of Al One and Bo Two_');
const chain = msg('communion', COMM, [chg('communion2', 'Sep 20', 'Bo Former', 'Mid Way', at(9)), chg('communion2', 'Sep 20', 'Mid Way', 'Eli Trial', at(2))], { since: SINCE });
check('  changed twice: who it had before the first, against who it has now', chain.text.split('\n')[7], '_Updated: Eli Trial in place of Bo Former_');
const noYear = msg('communion', COMM, [chg('communion2', 'Sep 20', 'Bo Former', 'Eli Trial', '2026-08-20T10:00:00Z', null)], { since: Date.parse('2026-08-01T00:00:00Z') });
check('  a logged change with no year takes the year nearest the day it was made', noYear.changed, 1);
const wrongYr = msg('communion', COMM, [chg('communion2', 'Sep 20', 'Bo Former', 'Eli Trial', at(3), 2027)], { since: SINCE });
check('  a change to the same date of another year is not this one', wrongYr.changed, 0);
check('  a change to another duty is not this one\'s',
  msg('communion', COMM, [chg('usher1', 'Sep 20', 'Bo Former', 'Eli Trial', at(3))], { since: SINCE }).changed, 0);
check('the year of a logged change: given, else nearest the change', [
  (call('_tmChangeAt', chg('x', 'Jan 4', 'a', 'b', '2026-11-20T00:00:00Z', null)) || {}).y,
  (call('_tmChangeAt', chg('x', 'Oct 4', 'a', 'b', '2026-11-20T00:00:00Z', null)) || {}).y,
  (call('_tmChangeAt', chg('x', 'Jan 4', 'a', 'b', '2026-11-20T00:00:00Z', 2026)) || {}).y], [2027, 2026, 2026]);

console.log('\nacross a new year, and the services that are not Sunday mornings');
const XMAS = [
  row('usher1', 'Dec 20', 'Ada Example', 11), row('usher1', 'Dec 24', 'Ben Sample', 11), row('usher1', 'Dec 25', 'Cy Test', 11),
  row('usher1', 'Dec 27', 'Dee Demo', 11), row('usher1', 'Dec 31 PM', 'Eli Trial', 11), row('usher1', 'Jan 3', 'Fay Mock', 0, 2027, true),
  row('usher2', 'Jan 3', 'Gus Probe', 0, 2027, true)
];
const xm = msg('ushers', XMAS, [], { from: { y: 2026, m: 11 }, months: 2 });
check('December into January, a weekday service named, the Watchnight after the morning', xm.text.split('\n').filter(l => /^\*\d/.test(l)),
  ['*20th Dec 2026*', '*24th Dec 2026* (Christmas Eve)', '*25th Dec 2026* (Christmas Day)', '*27th Dec 2026*', '*31st Dec 2026* (Watchnight Service)', '*3rd Jan 2027*']);
check('  the names still awaiting confirmation are counted', xm.pending, 2);
const LIT = XMAS.concat([row('liturgical', 'Dec 20', '{"day":"4th Sunday of Advent","color":"Purple"}', 11)]);
check('  "name each service" names the Sundays too, by the roster\'s liturgical day',
  msg('ushers', LIT, [], { from: { y: 2026, m: 11 }, months: 1, dayNames: true }).text.split('\n')[2], '*20th Dec 2026* (4th Sunday of Advent)');

console.log('\nwhat the screen says: this device\'s unsaved edits on top');
const local = { y: 2026, m: 8, cells: [
  { roleId: 'communion2', date: 'Sep 20', value: 'Kim New', original: 'Eli Trial', pending: false },
  { roleId: 'communion3', date: 'Sep 20', value: 'Fay Mock', original: 'Fay Mock', pending: false },
  { roleId: 'communion3', date: 'Sep 6', value: '__BLANK__', original: 'Cy Test', pending: false }
] };
const ov = call('_tmOverlay', COMM, [], local, new Date(NOW).toISOString()) || {};
check('two cells differ from what was loaded: two edits', ov.edits, 2);
const ovMsg = msg('communion', ov.rows || [], ov.changes || [], { since: SINCE });
check('  an unsaved name replaces the saved one, marked as a change made now',
  ovMsg.text.split('\n').slice(5, 8), ['*20th Sept 2026*', 'Dee Demo, Kim New and Fay Mock', '_Updated: Kim New in place of Eli Trial_']);
check('  an unsaved clear takes the name off', ovMsg.text.split('\n')[3], 'Ada Example and Ben Sample');
check('  nothing unsaved: the rows as they were', (call('_tmOverlay', COMM, [], { y: 2026, m: 8, cells: [local.cells[1]] }, '') || {}).rows === COMM, true);
check('  another month\'s rows untouched', (ov.rows || []).filter(r => r.month === 9).length, COMM.filter(r => r.month === 9).length);
R && (R.__STATE.rosterMonth = 8, R.__STATE.rosterYear = 2026);
if (R) {
  R.__STATE.rosterEdits.set('communion2__Sep_20', 'Kim New');
  R.__STATE.rosterOriginalValues.set('communion2__Sep_20', 'Eli Trial');
  R.__STATE.rosterEdits.set('liturgical__Sep_20', { day: 'x' });
  R.__STATE.rosterEdits.set('reading1__Sep_20', 'John 1:1');
  R.__STATE.rosterEdits.set('usher1__Dec_31_PM', 'Ada Example');
}
const lc = call('_tmLocal') || {};
check('the month on screen read from the roster\'s own state, duty cells only, with their dates',
  (lc.cells || []).map(c => c.roleId + '|' + c.date + '|' + c.value + '|' + c.original), ['communion2|Sep 20|Kim New|Eli Trial', 'usher1|Dec 31 PM|Ada Example|']);

// ---------------------------------------------------------------- the page
console.log('\nwhere it is, and how it reads and sends');
truthy('a WhatsApp Duties chip beside Team on a phone, and Team Message on the desk, both asking for the duty first',
  /id="rmpEnablersChip"[^\n]*\n\s*<span class="rmp-chip rmp-chip-wa" id="rmpTeamMsgChip"[^>]*onclick="RosterEngine\.openTeamDutyPicker\(\)"[^>]*><i class="fa-brands fa-whatsapp"><\/i><span class="rmp-chip__lbl">Duties<\/span><\/span>\r?\n\s*<span class="rmp-chip rmp-chip-tools" id="rmpToolsChip"/.test(raw) &&
  /id="rosterTeamMsgBtn" onclick="RosterEngine\.openTeamDutyPicker\(\)"/.test(raw) && !/id="rmpTeamMsgBtn"/.test(raw));
const pick = member('openTeamDutyPicker') || '';
truthy('  the picker lists every duty, the last one used marked, and a duty chosen opens its preview',
  /groups\.map\(function\(g\) \{/.test(pick) && /var groups = self\._tmGroups\(\), last = \(self\._tmPrefs\(\) \|\| \{\}\)\.g;/.test(pick) &&
  /close\(\);\r?\n\s*self\.openTeamMessage\(key\);/.test(pick) && /e\.key === 'Escape'/.test(pick));
truthy('  six chips stay one row on a 375px phone; under 370px Duties is its icon alone',
  /@media \(max-width: 400px\) \{\r?\n\s*#rosterMobilePremium \.rmp-cmdbar \{ gap: 4px; \}\r?\n\s*#rosterMobilePremium \.rmp-chip \{ padding: 7px 6px; \}/.test(raw) &&
  /@media \(max-width: 370px\) \{\r?\n\s*#rosterMobilePremium \.rmp-chip-wa \.rmp-chip__lbl \{ display: none; \}/.test(raw));
truthy('  and on the Enablers\' By Duty tab, the duty passed through _jsArg', /RosterEngine\.openTeamMessage\(\\''\+self\._jsArg\(tmKey\)\+'\\'\)/.test(raw));
const open = member('openTeamMessage') || '';
truthy('the window reads the year\'s rows with the pending flag and the changes over a month', /getAllForYear\(y, \{ pending: true \}\)/.test(open) &&
  /getChangesSince\(allRoles, since\)/.test(open) && /31 \* 86400000/.test(open));
truthy('  and lays this device\'s unsaved edits over them', /self\._tmOverlay\(\[\]\.concat\.apply\(\[\], res\[0\]\), res\[1\] \|\| \[\], self\._tmLocal\(\)/.test(open));
truthy('  a read that lands after another choice is dropped', /if \(mine !== tok \|\| !back\.parentNode\) return;/.test(open));
const ga = (raw.match(/  getAllForYear: function\(year, opts\) \{[\s\S]*?\n  \},/) || [''])[0];
truthy('getAllForYear adds pending_confirmation only when asked', /opts && opts\.pending \? ', pending_confirmation' : ''/.test(ga) && /\.select\(cols\)/.test(ga));
const gc = (raw.match(/  getChangesSince: function\(roleIds, sinceIso\) \{[\s\S]*?\n  \},/) || [''])[0];
truthy('getChangesSince pages past 1000 rows, in a stable order', /\.range\(from, from \+ 999\)/.test(gc) && /rows\.length < 1000 \? out : page\(from \+ 1000\)/.test(gc) &&
  /\.order\('changed_at', \{ ascending: true \}\)\.order\('id', \{ ascending: true \}\)/.test(gc) && /\.gte\('changed_at', sinceIso\)/.test(gc));
const send = member('_tmSend') || '';
truthy('it sends by api.whatsapp.com (_enWaUrl), never wa.me; a long one by the share sheet or copied',
  /this\._enWaUrl\('', msg\)/.test(send) && !/wa\.me/.test(send + open) && /msg\.length <= 3500/.test(send) && /navigator\.share\(\{ text: msg \}\)/.test(send));
truthy('  the preview is the chat\'s own formatting, escaped', /bub\.innerHTML = self\._enWaHtml\(st\.msg\)/.test(open));
truthy('  no browser confirm()', !/\bconfirm\(/.test(open));
const text = (marked.text || '') + (xm.text || '');
truthy('the message keeps to the Basic Multilingual Plane', text.length > 0 && ![...text].some(ch => ch.codePointAt(0) > 0xffff));

const failed = results.filter(r => !r.ok).length;
console.log('\n' + (results.length - failed) + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  console.log(failed ? 'negative control: failed as expected' : 'negative control: everything PASSED against source expected to be broken');
  process.exit(failed ? 0 : 1);
}
process.exit(failed ? 1 : 0);

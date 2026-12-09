'use strict';
// Harness for which duty rows a SERVICE CARD shows (the whole-month mobile
// view, RosterEngine.renderMobileMonthView).
//
// WHY THIS EXISTS
// Christmas Day is a Traditional service, and the band still plays it. The
// card left Guitarist, Bassist and Drummer out of a Traditional service
// altogether -- they are "not applicable" to that team -- so a musician the
// roster had a name against simply did not appear on the card for the
// service they were asked to play at. Nothing on the screen said why; the
// roster table and the 2-week view both showed them.
//
// The rule now: a duty this team does not use is left out while it is EMPTY,
// and shown once it has a name.
//
// WHAT IS EASY TO GET WRONG
//   - A grouped duty (Singers, Communion Assistants, Altar Guild, Ushers,
//     Sunday School) is ONE row carrying every slot. If every slot of a group
//     is off-team the whole row used to vanish -- so the test that matters is
//     a Contemporary service with a communion assistant typed in, where the
//     row has to come back, not just a slot.
//   - The open tally. An empty off-team slot must not count: this service
//     does not owe a third singer, and a card that says "2 open" because of
//     slots nobody will ever fill sends a PIC hunting for people.
//   - The applicability rules are read from the app's own
//     ROLE_NOT_APPLICABLE, and the role ids from the app's own ROLES, so a
//     renamed role fails here rather than quietly emptying a card.
//
// USAGE
//   node tools/service-card-offtype-harness.js                 # ../Index.html
//   node tools/service-card-offtype-harness.js path/to/file.html
//   node tools/service-card-offtype-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const raw = fs.readFileSync(INDEX, 'utf8');
const lines = raw.split('\n');

function sliceFrom(startIdx, opens, closes, name) {
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i].replace(/\r$/, ''));
    for (const ch of lines[i]) {
      if (opens.includes(ch)) { depth++; started = true; }
      else if (closes.includes(ch)) depth--;
    }
    if (started && depth === 0) return { text: out.join('\n'), line: startIdx + 1 };
  }
  throw new Error('unbalanced while extracting: ' + name);
}

// A method on the RosterEngine object literal.
function extractMethod(name) {
  const i = lines.findIndex(l => new RegExp('^    ' + name + ':\\s*function\\s*\\(').test(l));
  if (i < 0) throw new Error('method not found: ' + name);
  const r = sliceFrom(i, '{', '}', name);
  return { text: r.text.replace(/,\s*$/, ''), line: r.line };
}

// A value on that object literal: `    NAME: [ ... ],` / `    NAME: { ... },`
function extractProp(name, open, close) {
  const i = lines.findIndex(l => new RegExp('^    ' + name + ':\\s*\\' + open).test(l));
  if (i < 0) throw new Error('property not found: ' + name);
  const r = sliceFrom(i, open, close, name);
  const body = r.text.replace(new RegExp('^\\s*' + name + ':\\s*'), '').replace(/,\s*$/, '');
  return { text: body, line: r.line };
}

// A module-level `var NAME = { ... };`
function extractVar(name) {
  const i = lines.findIndex(l => new RegExp('^\\s*var ' + name + '\\s*=\\s*\\{').test(l));
  if (i < 0) throw new Error('var not found: ' + name);
  const r = sliceFrom(i, '{', '}', name);
  const body = r.text.replace(new RegExp('^\\s*var\\s+' + name + '\\s*=\\s*'), '').replace(/;\s*$/, '');
  return { text: body, line: r.line };
}

const render = extractMethod('renderMobileMonthView');
const roles = extractProp('ROLES', '[', ']');
const groupsSrc = extractProp('MOBILE_MULTI_PERSON_GROUPS', '{', '}');
const labelsSrc = extractProp('MOBILE_MULTI_PERSON_LABELS', '{', '}');
const notApp = extractVar('ROLE_NOT_APPLICABLE');

console.log('Extracted from ' + path.basename(INDEX) + ':');
console.log('  renderMobileMonthView @ line ' + render.line);
console.log('  ROLES @ line ' + roles.line + ', ROLE_NOT_APPLICABLE @ line ' + notApp.line + '\n');

const results = [];
function check(label, ok, note) {
  results.push(!!ok);
  console.log('  ' + (ok ? 'ok   ' : 'FAIL ') + label);
  if (!ok && note) console.log('         ' + note);
}

// _re is the emoji map; the labels only need to be findable by name.
const RE_STUB = new Proxy({}, { get: function () { return ''; } });
const evalIn = (src) => new Function('_re', 'return (' + src + ');')(RE_STUB);

const ROLES = evalIn(roles.text);
const GROUPS = evalIn(groupsSrc.text);
const LABELS = evalIn(labelsSrc.text);
const NOT_APPLICABLE = evalIn(notApp.text);

// Sanity: the ids this harness reasons about must still exist in the app.
const ROLE_IDS = ROLES.filter(r => r.type === 'role').map(r => r.id);
const NEEDED = ['drummer', 'guitarist', 'bassist', 'pianist', 'singer1', 'singer3',
                'communion1', 'communion2', 'altar1'];
const missing = NEEDED.filter(id => ROLE_IDS.indexOf(id) === -1);

// Render one card and give back the HTML it wrote.
function renderCard(serviceType, cells) {
  const edits = new Map();
  if (serviceType) edits.set('service_type__Dec_25', serviceType);
  Object.keys(cells).forEach(k => edits.set(k + '__Dec_25', cells[k]));

  let html = '';
  const ledgers = { set innerHTML(v) { html = String(v); }, get innerHTML() { return html; },
                    querySelectorAll: () => [] };
  const jump = { innerHTML: '', querySelectorAll: () => [] };
  const document = {
    getElementById: (id) => id === 'rmpServiceLedgers' ? ledgers : id === 'rmpDateJump' ? jump : null
  };

  const STATE = {
    rosterEdits: edits,
    rosterPendingCells: new Set(),
    picMode: false,
    rosterYear: 2026, rosterMonth: 11
  };
  const _autoFillRoleApplies = (roleId, team) =>
    (NOT_APPLICABLE[roleId] || []).indexOf(team) === -1;
  const addressedName = (roleId, v) => v;

  const env = {
    document, STATE, _autoFillRoleApplies, addressedName,
    Object, Array, String, Set, Map, console
  };
  const keys = Object.keys(env);
  const self = {
    ROLES, MOBILE_MULTI_PERSON_GROUPS: GROUPS, MOBILE_MULTI_PERSON_LABELS: LABELS,
    MOBILE_READER_PASSAGE: {}, MOBILE_READER_FOLLOWUP: {},
    escapeHtml: s => String(s == null ? '' : s),
    _roleWord: id => id,
    _serviceOverlaps: () => ({ byRole: {} }),
    getServiceDays: () => ([{ dateStr: 'Dec 25', displayName: 'CHRISTMAS DAY (Dec 25)', name: 'Christmas Day' }])
  };
  self.renderMobileMonthView = new Function(...keys, 'return (' + render.text.replace(/^\s*renderMobileMonthView:\s*/, '') + ');')(...keys.map(k => env[k]));
  self.renderMobileMonthView();
  return html;
}

// Does the card carry a row for this duty, with this name on it?
function hasRow(html, label) { return new RegExp('rmp-duty-label">[^<]*' + label).test(html); }
function tally(html) {
  const m = html.match(/data-filled="(\d+)" data-total="(\d+)"/);
  return m ? { filled: +m[1], total: +m[2] } : null;
}

console.log('a Traditional service, where the band is not normally rostered');
check('the role ids this harness names still exist in ROLES', !missing.length,
  'missing from the app: ' + missing.join(', '));

const withDrummer = renderCard('Traditional', { drummer: 'Evon Nathaniel', pianist: 'Aaron Jayaraj' });
check('a name in Drummer puts Drummer on the card', hasRow(withDrummer, 'Drummer'));
check('  and the name is on it', /Evon Nathaniel/.test(withDrummer));
check('  Guitarist, left blank, stays off', !hasRow(withDrummer, 'Guitarist'));
check('  Bassist, left blank, stays off', !hasRow(withDrummer, 'Bassist'));
check('  Pianist, which this team does use, is there as before', hasRow(withDrummer, 'Pianist'));

const bare = renderCard('Traditional', { pianist: 'Aaron Jayaraj' });
check('with the band blank, none of them is on the card',
  !hasRow(bare, 'Drummer') && !hasRow(bare, 'Guitarist') && !hasRow(bare, 'Bassist'));

console.log('\nthe open tally counts only what the service owes');
const tBare = tally(bare), tDrum = tally(withDrummer);
check('a filled off-team duty adds a filled slot, not an open one',
  tBare && tDrum && tDrum.total === tBare.total + 1 && tDrum.filled === tBare.filled + 1,
  'bare ' + JSON.stringify(tBare) + ' vs with drummer ' + JSON.stringify(tDrum));
// singer3/singer4 are not applicable to Traditional. They used to be counted
// anyway, because the group row collected every member id regardless.
// Measured as a DIFFERENCE, because the rest of the card is empty in these
// fixtures and its own open slots would drown the two being asked about.
// Before the fix the group collected all four singer ids whatever the team,
// so singer3 was already in the total and naming it moved nothing.
const sing0 = tally(renderCard('Traditional', { singer1: 'Sharon Wee', singer2: 'Patrina Goh' }));
const sing3 = renderCard('Traditional', { singer1: 'Sharon Wee', singer2: 'Patrina Goh', singer3: 'Grace Tan' });
const tSing3 = tally(sing3);
check('an empty off-team slot in a GROUP is not counted at all',
  sing0 && tSing3 && tSing3.total === sing0.total + 1 && tSing3.filled === sing0.filled + 1,
  'naming singer3 should add one slot, not reuse one already counted: ' +
  JSON.stringify(sing0) + ' -> ' + JSON.stringify(tSing3));
check('  and the third singer is named on the row', /Grace Tan/.test(sing3));

console.log('\na group whose every slot is off-team');
// Communion is not used on a Contemporary service, so the whole row used to
// disappear -- a name in it was invisible, not merely unlabelled.
const contemp = renderCard('Contemporary', { communion2: 'Cynthia Chin' });
check('a name in Communion Assistant brings the row back on Contemporary',
  hasRow(contemp, 'Communion') && /Cynthia Chin/.test(contemp));
const contempBare = renderCard('Contemporary', { guitarist: 'Someone' });
check('  with none typed in, the row stays off', !hasRow(contempBare, 'Communion'));
check('  and Guitarist, which Contemporary does use, is there', hasRow(contempBare, 'Guitarist'));

console.log('\nwith no service type set, nothing is filtered');
const noType = renderCard('', { drummer: 'Evon Nathaniel' });
check('every duty is offered', hasRow(noType, 'Drummer') && hasRow(noType, 'Guitarist') &&
  hasRow(noType, 'Communion'));

const passed = results.filter(Boolean).length, failed = results.length - passed;
console.log('\n' + passed + ' passed, ' + failed + ' failed');

if (EXPECT_BROKEN) {
  if (!failed) {
    console.log('\nBUT --expect-broken was given and everything passed.');
    console.log('This harness cannot tell the fix from its absence. Do not trust it.');
    process.exit(1);
  }
  console.log('\nFailures above are expected for pre-fix source.');
  process.exit(0);
}
process.exit(failed ? 1 : 0);

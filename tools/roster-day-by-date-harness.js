'use strict';
// Harness for a service the Roster names by its date (2026-12-09).
//
// From the operator, on a screenshot of the Use window after converting
// "Candlelight service 2017 liturgy" for Christmas Eve: "No coming Christmas
// Eve is on the Roster yet" -- "I can't seem to upload the liturgy for
// Christmas eve".
//
// The Roster HAS 24 Dec 2026 (service_type Contemporary) and 31 Dec PM (the
// Watchnight, Traditional), and its header calls them Christmas Eve and the
// Watchnight from the date alone (RosterEngine.getSpecialDays). But nobody
// had typed a liturgical day into either cell, and the Liturgy Library finds
// a service's dates by that day's NAME (_svlOccasionFor over getServiceMeta's
// `day`). A date with no name was no service at all, so Christmas Eve had no
// coming date and its liturgy could not be used.
//
//   1. SBQ_READINGS.rosterDayName (run, over the Roster's own special-day
//      list): Christmas Eve, Christmas Day, the Watchnight only on the PM
//      key, Good Friday and Easter from Easter's date, nothing for a Sunday.
//   2. getServiceMeta (run, against a stand-in database holding the live
//      December 2026 rows): a date with no day typed takes the Roster's
//      name and colour; a typed cell always wins.
//   3. End to end (run): the service page's _spUpcomingFor / _spNextFor and
//      the Christmas tile's _llSeasonNext now find 24 Dec and 31 Dec PM.
//   4. The first-visit walk through does not start over the Use window.
//   5. A service that is not on a Sunday is not called "this Sunday".
//
// USAGE
//   node tools/roster-day-by-date-harness.js
//   node tools/roster-day-by-date-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');

function extractFrom(text, startRe) {
  const ls = text.split('\n');
  const startIdx = ls.findIndex(l => startRe.test(l));
  if (startIdx < 0) throw new Error('not found: ' + startRe);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < ls.length; i++) {
    out.push(ls[i]);
    for (const ch of ls[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces: ' + startRe);
}
const take = re => { try { return extractFrom(SRC, re).replace(/,\s*$/, ''); } catch (e) { return ''; } };
const fn = n => take(new RegExp('^  function ' + n + '\\s*\\('));

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (detail !== undefined ? '\n         got ' + JSON.stringify(detail) : '')); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── The Roster's own special days (getSpecialDays + calculateEaster) ──
const special = take(/^    getSpecialDays: function\(/);
const easter = take(/^    calculateEaster: function\(/);
if (!special || !easter) { console.error('RosterEngine.getSpecialDays / calculateEaster not found'); process.exit(1); }
const RosterEngine = new Function('return ({ MONTHS_SHORT: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],\n' +
  special + ',\n' + easter + '\n});')();

// ── SBQ_READINGS, with a stand-in database ──
const readings = take(/^  var SBQ_READINGS = \{/);
if (!readings) { console.error('SBQ_READINGS not found'); process.exit(1); }

function client(rows) {
  return {
    from() {
      const f = {};
      const q = {};
      ['select', 'in', 'neq', 'eq', 'gte', 'lte', 'order'].forEach(m => { q[m] = (a, b) => { f[m] = (f[m] || []).concat([[a, b]]); return q; }; });
      q.range = (a, b) => { f.range = [a, b]; return q; };
      q.then = (res, rej) => {
        let data = rows.filter(r => {
          for (const [col, val] of (f.eq || [])) if (r[col] !== val) return false;
          for (const [col, vals] of (f.in || [])) if (vals.indexOf(r[col]) < 0) return false;
          for (const [col, val] of (f.neq || [])) if (r[col] === val) return false;
          for (const [col, val] of (f.gte || [])) if (r[col] < val) return false;
          for (const [col, val] of (f.lte || [])) if (r[col] > val) return false;
          return true;
        });
        if (f.range) data = data.slice(f.range[0], f.range[1] + 1);
        return Promise.resolve({ error: null, data }).then(res, rej);
      };
      return q;
    }
  };
}
function loadReadings(rows, win) {
  return new Function('getSupabaseClient', 'window', 'console', readings + '\nreturn SBQ_READINGS;')(
    () => client(rows), win, { warn() {}, log() {}, error() {} });
}

// The live December 2026 rows, as the Roster held them on 2026-12-09.
const LIVE = [
  { role_id: 'service_type', service_date: 'Dec 13', year: 2026, month: 11, value: 'Special' },
  { role_id: 'liturgical', service_date: 'Dec 13', year: 2026, month: 11, value: '{"day":"3rd Sunday of Advent","color":"Purple"}' },
  { role_id: 'service_type', service_date: 'Dec 20', year: 2026, month: 11, value: 'Special' },
  { role_id: 'liturgical', service_date: 'Dec 20', year: 2026, month: 11, value: '{"day":"4th Sunday of Advent","color":"Red"}' },
  { role_id: 'service_type', service_date: 'Dec 24', year: 2026, month: 11, value: 'Contemporary' },
  { role_id: 'service_type', service_date: 'Dec 25', year: 2026, month: 11, value: 'Traditional' },
  { role_id: 'liturgical', service_date: 'Dec 25', year: 2026, month: 11, value: '{"day":"Christmas Day","color":"White"}' },
  { role_id: 'service_type', service_date: 'Dec 27', year: 2026, month: 11, value: 'Contemporary' },
  { role_id: 'liturgical', service_date: 'Dec 27', year: 2026, month: 11, value: '{"day":"1st Sunday af Christmas","color":"White"}' },
  { role_id: 'service_type', service_date: 'Dec 31 PM', year: 2026, month: 11, value: 'Traditional' }
];

(async function main() {
  const R = loadReadings(LIVE, { RosterEngine });
  const has = typeof R.rosterDayName === 'function';

  console.log('1. The Roster\'s own name for a date');
  check('SBQ_READINGS.rosterDayName exists', has);
  const nm = k => has ? R.rosterDayName(k) : undefined;
  check('24 Dec is Christmas Eve, in white', same(nm('2026-12-24'), { day: 'Christmas Eve', color: 'White' }), nm('2026-12-24'));
  check('25 Dec is Christmas Day', same(nm('2026-12-25'), { day: 'Christmas Day', color: 'White' }), nm('2026-12-25'));
  check('31 Dec PM is the Watchnight', (nm('2026-12-31|pm') || {}).day === 'Watchnight Service', nm('2026-12-31|pm'));
  check('31 Dec in the morning is not the Watchnight', nm('2026-12-31') === null, nm('2026-12-31'));
  check('24 Dec PM is not Christmas Eve\'s morning name twice', nm('2026-12-24|pm') === null, nm('2026-12-24|pm'));
  check('Good Friday 2027 is found from Easter (26 Mar)', (nm('2027-03-26') || {}).day === 'Good Friday', nm('2027-03-26'));
  check('Ash Wednesday 2027 (10 Feb)', (nm('2027-02-10') || {}).day === 'Ash Wednesday', nm('2027-02-10'));
  check('Easter Sunday 2027 (28 Mar)', (nm('2027-03-28') || {}).day === 'Easter Sunday', nm('2027-03-28'));
  check('an ordinary Sunday has no name of its own', nm('2026-12-27') === null, nm('2026-12-27'));
  check('the same day of another month is nothing', nm('2026-11-24') === null, nm('2026-11-24'));
  check('a key that is not a date is nothing', nm('rubbish') === null, nm('rubbish'));
  const bare = loadReadings(LIVE, {});
  check('no Roster loaded: nothing, never a throw', has ? bare.rosterDayName('2026-12-24') === null : false);
  const broken = loadReadings(LIVE, { RosterEngine: { getSpecialDays() { throw new Error('boom'); } } });
  check('a Roster that throws: nothing', has ? broken.rosterDayName('2026-12-24') === null : false);

  console.log('\n2. getServiceMeta names a date the Roster names');
  const meta = await R.getServiceMeta('2026-12-01', '2027-01-31');
  check('24 Dec keeps its service type', (meta['2026-12-24'] || {}).serviceType === 'Contemporary', meta['2026-12-24']);
  check('24 Dec is named Christmas Eve', (meta['2026-12-24'] || {}).day === 'Christmas Eve', meta['2026-12-24']);
  check('...in white', (meta['2026-12-24'] || {}).color === 'White', meta['2026-12-24']);
  check('...and says the name came from the date', (meta['2026-12-24'] || {}).dayFromDate === true, meta['2026-12-24']);
  check('31 Dec PM is named the Watchnight', (meta['2026-12-31|pm'] || {}).day === 'Watchnight Service', meta['2026-12-31|pm']);
  check('a typed cell is kept and not marked', same(meta['2026-12-25'], { serviceType: 'Traditional', day: 'Christmas Day', color: 'White' }), meta['2026-12-25']);
  check('a Sunday keeps its own day', (meta['2026-12-27'] || {}).day === '1st Sunday af Christmas', meta['2026-12-27']);
  check('the 4th of Advent keeps the colour typed', (meta['2026-12-20'] || {}).color === 'Red', meta['2026-12-20']);
  check('no date is made up where the Roster has no service', !('2026-12-31' in meta) && !('2027-01-06' in meta), Object.keys(meta));
  const typed = LIVE.concat([{ role_id: 'liturgical', service_date: 'Dec 24', year: 2026, month: 11, value: '{"day":"Christmas Eve Candlelight","color":"Gold"}' }]);
  const m2 = await loadReadings(typed, { RosterEngine }).getServiceMeta('2026-12-01', '2026-12-31');
  const hue = LIVE.concat([{ role_id: 'liturgical', service_date: 'Dec 24', year: 2026, month: 11, value: '{"color":"Blue"}' }]);
  const m3 = await loadReadings(hue, { RosterEngine }).getServiceMeta('2026-12-01', '2026-12-31');
  check('a colour typed with no day: named Christmas Eve, the colour kept', same(m3['2026-12-24'], { serviceType: 'Contemporary', color: 'Blue', day: 'Christmas Eve', dayFromDate: true }), m3['2026-12-24']);
  check('a day typed for 24 Dec always wins, its colour too', same(m2['2026-12-24'], { serviceType: 'Contemporary', day: 'Christmas Eve Candlelight', color: 'Gold' }), m2['2026-12-24']);

  console.log('\n3. The Liturgy Library finds them');
  const occSrc = fn('_svlOccasionFor'), upSrc = fn('_spUpcomingFor'), nextSrc = fn('_spNextFor'), seasonSrc = fn('_llSeasonNext');
  check('the page\'s helpers are found', !!(occSrc && upSrc && nextSrc && seasonSrc));
  const lib = new Function(occSrc + '\n' + upSrc + '\n' + nextSrc + '\n' + seasonSrc +
    '\nreturn { occFor: _svlOccasionFor, up: _spUpcomingFor, next: _spNextFor, season: _llSeasonNext };')();
  const today = '2026-12-09';
  const eve = lib.up('christmas-eve', meta, today, lib.occFor);
  check('Christmas Eve\'s coming services: 24 Dec, Contemporary', same(eve, [{ key: '2026-12-24', day: 'Christmas Eve', color: 'White', type: 'contemporary' }]), eve);
  const wn = lib.next('watchnight', meta, today, lib.occFor);
  check('the Watchnight\'s next date is 31 Dec PM', wn && wn.key === '2026-12-31|pm' && wn.type === 'traditional', wn);
  const xmas = lib.season(['christmas-eve', 'christmas-day', 'watchnight'], meta, today, lib.occFor)
    .map(r => r.id + ':' + (r.next ? r.next.key : '-'));
  check('the Christmas tile lists all three with a date, soonest first',
    same(xmas, ['christmas-eve:2026-12-24', 'christmas-day:2026-12-25', 'watchnight:2026-12-31|pm']), xmas);

  console.log('\n4. The walk through waits for the Use window');
  // It came up over the Use window: it starts by itself 0.9s after a
  // service's page first opens on a device, and a Use pressed in that time
  // was covered by it.
  const auto = SRC.split('\n').filter(l => /spTour\(\);\s*$/.test(l) && /_spPad/.test(l));
  check('the timed start is found once', auto.length === 1, auto.length);
  check('...and does not start over Use, Convert, Remove, the chooser or the blend',
    auto.length === 1 && /!document\.querySelector\('\.sp-usewin, #cvModal, #spCmp'\)/.test(auto[0]), auto[0]);

  console.log('\n5. A service that is not on a Sunday is not called one');
  const dw = fn('_spDayWord');
  check('the date word is found', !!dw);
  const word = dw ? new Function(dw + '\nreturn _spDayWord;')() : () => null;
  check('the Watchnight (Thu 31 Dec PM) is a service', word('2026-12-31|pm') === 'service', word('2026-12-31|pm'));
  check('Christmas Day (Fri 25 Dec) is a service', word('2026-12-25') === 'service', word('2026-12-25'));
  check('the 4th of Advent (20 Dec) is a Sunday', word('2026-12-20') === 'Sunday', word('2026-12-20'));
  check('no date is a service', word('') === 'service', word(''));
  check('the empty card asks it', /No Liturgy App File for this ' \+ _spDayWord\(next\.key\) \+ ' yet/.test(SRC));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail > 0) { console.log('Negative control holds: ' + fail + ' check(s) fail on this source.'); process.exit(0); }
    console.error('Expected failures on pre-fix source, but every check passed.');
    process.exit(1);
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

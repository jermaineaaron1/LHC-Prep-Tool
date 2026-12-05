'use strict';
// Harness for the Liturgy Library's Sundays and Church Year (2026-12-05).
// From the operator, on five marked-up screenshots:
//   1. "For the Advent Services, I find that I can only work on the upcoming
//      service (as per the date) and can't work on the previous and the
//      upcoming, please grant access to navigate between the Sundays (I
//      think Lent should behave the same)" -- drawn as "< 1st 2nd 3rd 4th >"
//      under the Active Liturgy card.
//   2. "Give clear and thick borderlines on files in the file repository".
//   3. "When clicking inside each of the church year icons, it goes straight
//      to the readings, rather I want the liturgy to be the priority".
//   4. "a more neater and less wordy outlook ... not revealing everything in
//      one page but within buttons and windows".
//
//   1. The church year and the row of dates (run): which church year a date
//      is in, the dates in the row, their names, whether each has its order.
//   2. The row drawn (run): the chosen date, the coming one marked Next, the
//      dates gone by, the arrows, nothing for a service of one date.
//   3. Choosing a date (run): spAt -- the card's order and reads cleared and
//      read again for that date; _spLoad keeps the date chosen; a past date
//      says so and offers no Use; "This Year" stays the coming service's.
//   4. Where a file is used: another date of this service is chosen on the
//      page, not opened in the Builder (run).
//   5. The Church Year tiles (run): one service opens its page; several ask
//      which, soonest first, with each one's next date; the window closes.
//   6. Less wordy, thicker edges: the lines under the headings, the tip and
//      the how-to paragraphs went; a file's size and date are its title.
//
// USAGE
//   node tools/liturgy-library-sundays-harness.js
//   node tools/liturgy-library-sundays-harness.js <Index.html> --expect-broken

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
const fn = n => { try { return extractFrom(SRC, new RegExp('^  function ' + n + '\\s*\\(')); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
// Run named functions from the page with stand-ins; ret is the expression
// handed back (a function, or an object of them).
const run = (names, env, ret) => {
  const bodies = names.map(fn);
  if (bodies.some(b => !b)) return null;
  const keys = Object.keys(env || {});
  try { return new Function(...keys, bodies.join('\n') + '\nreturn ' + ret + ';')(...keys.map(k => env[k])); }
  catch (e) { console.log('        (could not run: ' + e.message + ')'); return null; }
};
const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const shortDate = k => { const p = String(k).slice(0, 10).split('-'); return (+p[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1]; };
// The season's Sunday of a day's name, as _llSundayOf answers (enough of it).
const sundayOf = day => {
  const t = String(day || '').toLowerCase(), m = /(\d)(?:st|nd|rd|th) sunday of advent/.exec(t);
  if (m) return { occ: 'advent', key: 'advent:' + m[1], short: 'Advent ' + m[1] };
  if (/baptism of our lord/.test(t)) return { occ: 'epiphany', key: 'epiphany:1', short: 'Baptism' };
  if (/2nd sunday after epiphany/.test(t)) return { occ: 'epiphany', key: 'epiphany:2', short: 'Epiphany 2' };
  return null;
};
const advent = (y, d1) => [0, 7, 14, 21].map((n, i) => {
  const d = new Date(y, 10, d1 + n);
  const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return { key: k, day: ORD[i + 1] + ' Sunday of Advent', color: 'Purple', type: 'traditional' };
});
const A25 = advent(2025, 30), A26 = advent(2026, 29);
const DATES = A25.concat(A26);

// ------------------------------------------------------------ 1. the church year, the row
console.log('\n1. The church year and the row of dates');
const C = run(['_llChurchYear', '_spRunOf', '_spSunLabel', '_spDayState'],
  { _llSundayOf: sundayOf, LL_ORD: ORD, _lfShortDate: shortDate },
  '{ cy: _llChurchYear, run: _spRunOf, label: _spSunLabel, state: _spDayState }');
check('the row\'s helpers are on the page', !!C);
if (C) {
  check('a church year begins at Advent: 29 Nov 2026 is 2026, 28 Nov 2026 still 2025; Christmas and Easter are in the year their Advent began',
    C.cy('2026-11-29') === 2026 && C.cy('2026-11-28') === 2025 && C.cy('2026-12-25') === 2026 && C.cy('2027-03-28') === 2026 &&
    C.cy('2025-11-30') === 2025 && C.cy('2025-11-29') === 2024 && C.cy('') === null,
    [C.cy('2026-11-29'), C.cy('2026-11-28'), C.cy('2026-12-25'), C.cy('2027-03-28'), C.cy('2025-11-30'), C.cy('2025-11-29')].join(','));
  const r1 = C.run(DATES, '2026-12-06').map(x => x.key), r2 = C.run(DATES, '2025-12-07').map(x => x.key), r3 = C.run(DATES, '').map(x => x.key);
  check('the row is the chosen date\'s church year: this Advent\'s four Sundays, not last year\'s',
    r1.join() === A26.map(x => x.key).join() && r2.join() === A25.map(x => x.key).join(), r1.join() + ' / ' + r2.join());
  check('...with no date chosen, the last date\'s', r3.join() === A26.map(x => x.key).join(), r3.join());
  const long = []; for (let i = 0; i < 20; i++) long.push({ key: '2026-' + String(1 + Math.floor(i / 4)).padStart(2, '0') + '-' + String(1 + (i % 4) * 7).padStart(2, '0') });
  const w1 = C.run(long, long[10].key, 7), w2 = C.run(long, long[0].key, 7), w3 = C.run(long, long[19].key, 7);
  check('a church year of many dates (an ordinary Sunday) shows the seven around the one chosen, never past either end',
    w1.length === 7 && w1[3].key === long[10].key && w2[0].key === long[0].key && w2.length === 7 && w3[6].key === long[19].key && w3.length === 7,
    [w1.map(x => x.key).join(), w2[0].key, w3[6].key].join(' | '));
  check('a date is named by its Sunday of the season ("2nd"), its own name (Baptism), else the date',
    C.label({ key: '2026-12-06', day: '2nd Sunday of Advent' }, 'advent') === '2nd' &&
    C.label({ key: '2027-01-10', day: 'Baptism of Our Lord' }, 'epiphany') === 'Baptism' && C.label({ key: '2027-01-17', day: '2nd Sunday after Epiphany' }, 'epiphany') === '2nd' &&
    C.label({ key: '2026-11-22', day: 'Christ the King' }, 'ordinary-traditional') === '22 Nov' &&
    C.label({ key: '2026-12-06', day: '2nd Sunday of Advent' }, 'ordinary-traditional') === '6 Dec');
  const raw = [{ iso: '2026-11-29', svl: 'x' }, { iso: '2026-12-06', svl: '' }, { iso: '2026-12-06', svl: '' }];
  check('a date with its order says so; one with a liturgy in it says that',
    C.state(raw, '2026-11-29') === 'liturgy' && C.state(raw, '2026-12-06') === 'order' && C.state(raw, '2026-12-13') === '' && C.state(null, '2026-12-13') === '');
}

// ------------------------------------------------------------ 2. the row drawn
console.log('\n2. The row drawn');
const N = run(['_llChurchYear', '_spRunOf', '_spSunLabel', '_spDayState', '_spSunNavHtml'],
  { _llSundayOf: sundayOf, LL_ORD: ORD, _lfShortDate: shortDate, _lfE: E, _lfLongDate: k => 'long ' + k,
    _mvTodayIso: () => '2026-12-05', getOccasionById: id => ({ id, label: 'Advent Sundays' }) }, '_spSunNavHtml');
check('the row is on the page', !!N);
if (N) {
  const d = { occ: 'advent', dates: DATES, next: A26[1], coming: A26[1], usesRaw: [{ iso: '2026-11-29', svl: 'x' }, { iso: '2026-12-06', svl: '' }] };
  const h = N(d);
  const chips = h.match(/<button type="button" class="svp-sun(?: [^"]*)?"[^>]*>/g) || [];
  check('four Sundays, 1st to 4th, each with its date', chips.length === 4 && /<b>1st<\/b><small>29 Nov<\/small>/.test(h) && /<b>4th<\/b><small>20 Dec<\/small>/.test(h), h);
  check('the chosen date is lit and is the coming one: marked Next', /class="svp-sun is-on is-next" data-k="2026-12-06" aria-current="date"/.test(h) &&
    (h.match(/<em>Next<\/em>/g) || []).length === 1, chips.join('\n'));
  check('a date gone by is marked so; one with a liturgy has a filled dot, one with only its order an open one',
    /class="svp-sun is-past" data-k="2026-11-29"[^>]*><b>1st<\/b><small>29 Nov<\/small><i class="svp-sun__dot is-liturgy"/.test(h) &&
    /data-k="2026-12-06"[^]*?<i class="svp-sun__dot is-order"/.test(h) && !/data-k="2026-12-13"[^>]*>[^]*?svp-sun__dot[^]*?data-k="2026-12-20"/.test(h));
  check('the arrows go to the service before and after, across church years too',
    /class="svp-suns__arr" data-k="2026-11-29" onclick="LiturgyModule\.spAt\(this\.dataset\.k\)"/.test(h) && /class="svp-suns__arr" data-k="2026-12-13"/.test(h));
  const first = N(Object.assign({}, d, { next: A25[0] })), last = N(Object.assign({}, d, { next: A26[3] }));
  check('...none before the first, none after the last', /class="svp-suns__arr" disabled aria-label="The service before"/.test(first) &&
    /class="svp-suns__arr" disabled aria-label="The service after"/.test(last) && /class="svp-suns__arr" data-k="2025-12-07"/.test(first) &&
    /class="svp-suns__arr" data-k="2026-12-13"/.test(last), first.slice(0, 400));
  check('...last year\'s Sundays when one of them is chosen', /data-k="2025-11-30"/.test(first) && !/data-k="2026-12-06" aria/.test(first) && !/<em>Next<\/em>/.test(first));
  check('nothing for a service of one date, or none', N({ occ: 'christmas-eve', dates: [A26[0]], next: A26[0] }) === '' && N({ occ: 'x', dates: [] }) === '' && N(null) === '');
  check('the row sits under the Active Liturgy card, on This Year only',
    /chips \+ \(_sp\.year === 'this' \? _spMakeHtml\(d, orderId\) \+ _spSunNavHtml\(d\) : ''\) \+ '<\/section>'/.test(fn('_spResHtml')));
}

// ------------------------------------------------------------ 3. choosing a date
console.log('\n3. Choosing a date');
{
  const log = [];
  const env = { _spData: null, _sp: { occ: 'advent', year: '2025', change: true }, _pl: { occ: 'advent', key: '2026-12-06' }, _spTok: 4,
    renderService: () => log.push('render'), _spLoadDate: (d, tok) => { log.push('load ' + d.next.key + ' ' + tok); return Promise.resolve(); },
    _mvTodayIso: () => '2026-12-05' };
  const S = run(['_spSelect', 'spAt'], env, '{ at: spAt, set: function(d) { _spData = d; }, get tok() { return _spTok; } }');
  check('spAt is on the page', !!S);
  if (S) {
    const d = { occ: 'advent', dates: DATES, next: A26[1], coming: A26[1], order: { id: 'o6' }, orderTpl: { a: 1 }, orderFull: {}, orderItems: [1], reads: { gospel: 'Mark 1' }, prayer: 'P', people: { a: 1 }, lect: {} };
    S.set(d);
    S.at('2026-12-13');
    check('choosing the 3rd Sunday makes it the card\'s date, its order and reads cleared until they are read',
      d.next === A26[2] && d.order === null && d.orderTpl === null && d.orderFull === null && d.orderItems.length === 0 &&
      Object.keys(d.reads).length === 0 && d.prayer === '' && d.past === false && d.coming === A26[1], JSON.stringify(d.next));
    check('...the page remembers it, on This Year, the chooser shut, and the planning tabs follow it',
      env._sp.at === '2026-12-13' && env._sp.year === 'this' && env._sp.change === false && env._pl.key === '', JSON.stringify(env._sp) + JSON.stringify(env._pl));
    check('...drawn at once, then that date read with a new token (an older read is left)', log.join('|') === 'render|load 2026-12-13 5' && S.tok === 5, log.join('|'));
    log.length = 0;
    S.at('2026-12-13'); S.at('2027-01-01');
    check('the date already shown, or one not of this service, does nothing', log.length === 0, log.join('|'));
    S.at('2026-11-29');
    check('a date gone by is said to be past', d.past === true && d.next.key === '2026-11-29');
    env._sp.occ = 'lent'; log.length = 0;
    S.at('2026-12-20');
    check('nothing while another service is on the page', log.length === 0);
  }
}
{
  // _spLoad keeps the date chosen, reads a year back, and hands the date to _spLoadDate.
  const log = [], meta = {};
  DATES.forEach(x => { meta[x.key] = { day: x.day, color: 'Purple', serviceType: 'Traditional' }; });
  meta['2026-12-24'] = { day: 'Christmas Eve', serviceType: 'Traditional' };
  const sb = { from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [{ id: 'r1', year: 2025 }] }) }) }) };
  const iso = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const env = { _spData: null, _spTok: 0, _sp: { occ: 'advent', at: '2025-12-14' }, SBQ_LITURGY: { _sb: () => sb },
    SBQ_READINGS: { getServiceMeta: (a, b) => { log.push('meta ' + a + ' ' + b); return Promise.resolve(meta); } },
    _mvTodayIso: x => x ? iso(x) : '2026-12-05', window: { WO: { occasionFor: day => /advent/i.test(day) ? 'advent' : 'other' } }, WO: { occasionFor: day => /advent/i.test(day) ? 'advent' : 'other' },
    renderService: () => log.push('render'), _spUsesLoad: () => log.push('uses'), _spLoadDate: (d, tok) => { log.push('date ' + (d.next && d.next.key) + ' ' + tok); return Promise.resolve(); } };
  const L = run(['_spNextFor', '_spUpcomingFor', '_spSelect', '_spLoad'], env, '{ load: _spLoad, get data() { return _spData; } }');
  check('_spLoad is on the page', !!L);
  if (L) {
    const wait = L.load('advent');
    Promise.resolve(wait).then(() => {
      const d = L.data, a = (log[0] || '').split(' ')[1], back = Math.round((Date.now() - new Date(a + 'T12:00:00').getTime()) / 86400000);
      check('the roster is read a year back, so the dates before the coming one can be chosen', back >= 365 && back <= 372, log[0] + ' (' + back + ' days)');
      check('every date of the service is known, the coming one apart, and the date chosen on the page kept',
        d && d.dates.length === 8 && d.coming && d.coming.key === '2026-12-06' && d.next.key === '2025-12-14' && d.past === true &&
        d.upcoming.length === 3 && d.order === null, d && JSON.stringify({ n: d.next && d.next.key, c: d.coming && d.coming.key, u: d.upcoming.length }));
      check('...and that date\'s order and reads are read', log.indexOf('date 2025-12-14 1') !== -1, log.join('|'));
      env._sp.at = '2024-01-01'; log.length = 0;
      return L.load('advent').then(() => {
        check('a date chosen that is not on the roster falls back to the coming one', L.data.next.key === '2026-12-06' && L.data.past === false, L.data.next && L.data.next.key);
        summary();
      });
    }).catch(e => { check('_spLoad ran', false, e && e.stack); summary(); });
  }
}
{
  const ty = run(['_spThisYear'], {}, '_spThisYear');
  check('"This Year" stays the coming service\'s year when a date of another year is chosen',
    ty && ty({ coming: { key: '2026-12-06' }, next: { key: '2025-12-07' } }) === '2026' && ty({ next: { key: '2025-12-07' } }) === '2025');
  const env = { _sp: { occ: 'advent' }, LL_SUNDAYS: { advent: [] }, _llSundayOf: () => null, _llCycle: () => 'Year B', _spTypeName: t => t === 'traditional' ? 'Traditional' : t,
    _spForNext: () => [{ id: 'f1', title: 'Advent liturgy', year: 2025, data: {} }], _llSundaysText: () => 'All Sundays', _llYearText: (o, y) => String(y),
    _spInUseHtml: () => 'IN USE', _spDateTile: k => '[' + k + ']', _lfE: E, _lfLongDate: k => 'long ' + k };
  const M = run(['_spActHd', '_spMakeHtml'], env, '_spMakeHtml');
  if (M) {
    const coming = M({ next: A26[2], rows: [] }, ''), past = M({ next: A26[0], past: true, rows: [] }, '');
    check('a coming date with no order: Not chosen yet, its Liturgy App Files with Use, and the Builder',
      /Not chosen yet/.test(coming) && /LiturgyModule\.spUse\(this\.dataset\.id, this\.dataset\.key\)/.test(coming) && /svp-builder/.test(coming), coming);
    check('a date gone by with no order: Past service, said in a line, nothing to Use',
      /class="sp-make svp-act svp-act--none is-past"/.test(past) && /svp-act__badge is-past">Past service/.test(past) && /No order was made for this service\./.test(past) &&
      !/spUse\(|svp-builder/.test(past), past);
    check('a date with its order: the Active Liturgy card', M({ next: A26[1], order: { id: 'o' }, rows: [] }, 'o') === 'IN USE');
  } else check('_spMakeHtml runs', false);
  const use = fn('_spInUseHtml'), fol = fn('_spFollowHtml');
  check('a date gone by with its order: Past service, and no Change (Use and blend are for coming services)',
    /\(d\.past \? '' : '<button type="button" class="svp-chg" onclick="LiturgyModule\.spoPick\(\)"/.test(use) &&
    /_spActHd\(d\.past \? 'Past service' : used \? 'Ready for Church Use'/.test(use) && /svp-act' \+ \(d\.past \? ' is-past' : ''\)/.test(use));
  check('...its readings note folded to a line, and no Update the order for a service gone by',
    /<details class="spi-follow__rd"><summary class="spi-follow__h">/.test(fol) && /<\/ul><\/details>/.test(fol) && /\(f\.lag && !d\.past \?/.test(fol));
  check('opening a service again keeps the date chosen on it; a date can be asked for',
    /function openService\(occId, from, tab, at\) \{/.test(SRC) && /at: at != null \? String\(at\) : \(_sp\.occ === occId \? \(_sp\.at \|\| ''\) : ''\)/.test(fn('openService')));
  check('a read for a date answers only while that date is shown',
    /if \(tok !== _spTok \|\| _spData !== d \|\| d\.next !== next\) return;/.test(fn('_spLoadDate')) && /if \(tok !== _spTok \|\| d\.next !== next\) return;/.test(fn('_spLoadDate')));
}

// ------------------------------------------------------------ 4. where a file is used
console.log('\n4. Where a file is used');
{
  const log = [];
  const env = { _spData: { order: { id: 'o6' }, dates: DATES }, _sp: { tab: 'notes', res: 'files' }, renderService: () => log.push('render'),
    spAt: k => log.push('at ' + k), showToast: () => {}, _lfShortDate: shortDate, _llOpenInBuilder: id => log.push('builder ' + id),
    setTimeout: () => {}, document: { querySelector: () => null } };
  const G = run(['spGoUse'], env, 'spGoUse');
  check('spGoUse is on the page', !!G);
  if (G) {
    G('o13', '2026-12-13');
    check('a use on another date of this service chooses that date here, on the Liturgy Order tab', log.join('|') === 'at 2026-12-13' && env._sp.tab === 'order' && env._sp.res === 'liturgy', log.join('|'));
    log.length = 0; G('o6', '2026-12-06');
    check('the date shown is lit where it is', log.join('|') === 'render', log.join('|'));
    log.length = 0; G('o9', '2027-05-16');
    check('a date of another service opens in the Liturgy Builder, as before', log.join('|') === 'builder o9', log.join('|'));
  }
}

// ------------------------------------------------------------ 5. the Church Year tiles
console.log('\n5. The Church Year tiles');
{
  const known = ['advent', 'christmas-eve', 'christmas-day', 'watchnight', 'epiphany', 'lent', 'ash-wednesday', 'easter', 'easter-season', 'pentecost', 'holy-trinity',
    'palm-sunday', 'maundy-thursday', 'good-friday', 'ordinary-traditional', 'ordinary-contemporary', 'reformation'];
  const log = [], meta = { '2026-12-24': { day: 'Christmas Eve' }, '2026-12-25': { day: 'Christmas Day' }, '2025-12-31': { day: 'Watchnight' } };
  let gone = ['watchnight'];
  const consts = (SRC.match(/  var LL_SEASON_OCCS = \{[^]*?\};\n/) || [''])[0];
  const env = { getOccasionById: id => known.indexOf(id) !== -1 ? { id, label: id.toUpperCase(), icon: 'fa-star' } : null,
    _llSeason: k => ({ key: k, label: k, icon: 'fa-star', ink: '#123', bg: '#fff' }), openService: (id, from) => log.push('service ' + id + ' ' + from),
    _llSeasonPick: (s, ids) => log.push('pick ' + s.key + ' ' + ids.join(',')), _llYearMetaLoad: () => Promise.resolve(meta), _todayISO: () => '2026-12-05',
    _llSeasonOf: d => /christmas/i.test(d) ? 'christmas' : '', SBQ_READINGS: { keyDate: k => k.slice(0, 10) }, lfOpenDay: k => log.push('readings ' + k), showToast: () => {} };
  const keys = Object.keys(env);
  let T = null;
  try { T = new Function(...keys, consts + [fn('_llSeasonOccs'), fn('_spNextFor'), fn('_llSeasonNext'), fn('llSeasonGo')].join('\n') +
    '\nreturn { go: llSeasonGo, occs: _llSeasonOccs, next: _llSeasonNext };')(...keys.map(k => env[k])); } catch (e) { console.log('        ' + e.message); }
  check('the tiles\' services are on the page', !!T && !!consts);
  if (T) {
    T.go('advent'); T.go('epiphany');
    check('Advent opens Advent Sundays\' page, the liturgy first (not the readings); so does Epiphany', log.join('|') === 'service advent hub|service epiphany hub', log.join('|'));
    log.length = 0; T.go('christmas'); T.go('lent'); T.go('holyweek'); T.go('ordinary');
    check('a season of several services asks which: Christmas, Lent (Ash Wednesday and its Sundays), Holy Week, Ordinary Time',
      log[0] === 'pick christmas christmas-eve,christmas-day,watchnight' && log[1] === 'pick lent ash-wednesday,lent' &&
      log[2] === 'pick holyweek palm-sunday,maundy-thursday,good-friday' && log[3] === 'pick ordinary ordinary-traditional,ordinary-contemporary,reformation', log.join('|'));
    known.splice(known.indexOf('watchnight'), 1);
    check('a service the library does not have is left out', T.occs('christmas').join() === 'christmas-eve,christmas-day', T.occs('christmas').join());
    const occFor = day => /eve/i.test(day) ? 'christmas-eve' : /christmas day/i.test(day) ? 'christmas-day' : /watchnight/i.test(day) ? 'watchnight' : 'x';
    const nx = T.next(['watchnight', 'christmas-day', 'christmas-eve'], meta, '2026-12-05', occFor);
    check('each service with its next date, the soonest first; one with none last (last year\'s Watchnight is gone)',
      nx.map(r => r.id).join() === 'christmas-eve,christmas-day,watchnight' && nx[0].next.key === '2026-12-24' && nx[2].next === null, JSON.stringify(nx));
    log.length = 0;
    T.go('nothing-here');
    setTimeout(() => {
      check('a season with no service of its own still opens its readings', log.join('|') === 'readings 2026-12-24' || log.join('|') === '', log.join('|'));
    }, 0);
  }
  // The window itself, against a tiny document.
  const body = { kids: [], appendChild(el) { el.parentNode = body; this.kids.push(el); } };
  const els = {};
  const mk = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, querySelector() { return null; }, set id(v) { this._id = v; els[v] = this; }, get id() { return this._id; } });
  body.removeChild = el => { body.kids = body.kids.filter(x => x !== el); el.parentNode = null; delete els[el.id]; };
  const listeners = [];
  const env2 = { document: { createElement: mk, body, getElementById: id => els[id] || null, addEventListener: (t, f) => listeners.push(f), removeEventListener: (t, f) => listeners.splice(listeners.indexOf(f), 1) },
    getOccasionById: id => ({ id, label: { 'christmas-eve': 'Christmas Eve', 'christmas-day': 'Christmas Day' }[id], icon: 'fa-fire' }), _lfE: E,
    _llYearMetaLoad: () => Promise.resolve({ '2026-12-24': { day: 'Christmas Eve' } }), _todayISO: () => '2026-12-05', openService: (id, f) => opened.push(id + ' ' + f),
    window: { WO: { occasionFor: day => /eve/i.test(day) ? 'christmas-eve' : 'x' } }, WO: { occasionFor: day => /eve/i.test(day) ? 'christmas-eve' : 'x' } };
  const opened = [];
  const keys2 = Object.keys(env2);
  let W = null;
  try { W = new Function(...keys2, 'var _llSpKey = null;\n' + [fn('_spNextFor'), fn('_llSeasonNext'), fn('_llSeasonPick'), fn('llSeasonClose'), fn('llSeasonOpen'), fn('_llDayShort')].join('\n') +
    '\nreturn { pick: _llSeasonPick, close: llSeasonClose, open: llSeasonOpen };')(...keys2.map(k => env2[k])); } catch (e) { console.log('        ' + e.message); }
  check('the window is on the page', !!W);
  if (W) {
    W.pick({ key: 'christmas', label: 'Christmas', icon: 'fa-star', ink: '#a16207', bg: '#fdf6dc' }, ['christmas-eve', 'christmas-day']);
    const w = els.llSeasonPick, h0 = w ? w.innerHTML : '';
    check('a window on the page asks "Which service?", a row each, while the roster is read',
      !!w && w.attrs.role === 'dialog' && w.attrs['aria-modal'] === 'true' && /<h3 id="llspT">Christmas<\/h3>/.test(h0) && /Which service\?/.test(h0) &&
      (h0.match(/class="llsp__row"/g) || []).length === 2 && /Reading the roster/.test(h0) && listeners.length === 1, h0);
    setTimeout(() => {
      const h1 = els.llSeasonPick ? els.llSeasonPick.innerHTML : '';
      check('...then each with its next date, the soonest first, or none on the roster',
        /data-id="christmas-eve"[^]*Next: Thu 24 Dec[^]*data-id="christmas-day"[^]*No date on the roster yet/.test(h1), h1);
      check('...in the season\'s colours', /style="--ll-sink:#a16207;--ll-bg:#fdf6dc"/.test(h1));
      W.open('christmas-day');
      check('a row opens its service\'s page and the window goes, its Escape key with it', opened.join() === 'christmas-day hub' && !els.llSeasonPick && listeners.length === 0, opened.join());
    }, 5);
  }
  check('the tile\'s window and the date row are reached from the page', /llSeasonClose: llSeasonClose, llSeasonOpen: llSeasonOpen, spAt: spAt,/.test(SRC));
  check('a tile, a row of its window and a Services card open on the coming Sunday; back from the Builder keeps the date chosen',
    /openService\(ids\[0\], 'hub', 'order', ''\)/.test(fn('llSeasonGo')) && /openService\(id, 'hub', 'order', ''\)/.test(fn('llSeasonOpen')) &&
    /LiturgyModule\.openService\(this\.dataset\.id, \\'services\\', \\'order\\', \\'\\'\)/.test(SRC) && /openService\(b\.occ, b\.from \|\| 'services', 'order'\);/.test(fn('llBackToLib')));
}

// ------------------------------------------------------------ 6. less wordy, thicker edges
console.log('\n6. Less wordy, thicker edges');
{
  const res = fn('_spResHtml'), row = fn('_spDocRow'), mk = fn('_spMakeHtml');
  check('no line under the Liturgy Library and Files Repository headings; no tip under the files (it is the list\'s title)',
    /<h2 id="svpLibT">Liturgy Library<\/h2><\/div>/.test(res) && /<h2 id="svpFilesT">Files Repository<\/h2><\/div>/.test(res) &&
    !/class="sp-tip"/.test(res) && /'<ul class="sp-docs svp-rows" title="' \+ _lfE\(tip\) \+ '">'/.test(res));
  check('the how-to paragraphs and Show me how\'s big button went: a ? in the card\'s heading starts the walk through',
    !/sp-how|sp-tourbtn/.test(mk) && /class="svp-act__help" onclick="LiturgyModule\.spTour\(\)"/.test(fn('_spActHd')));
  check('a file\'s line is its kind, its year and its lectionary year; its size and when it was added are its title',
    !/\(size \? ' · '/.test(row) && !/\(added \? ' · '/.test(row) && /' title="' \+ _lfE\(\[k\.label, size, added\]\.filter\(Boolean\)\.join\(' · '\)\) \+ '" draggable="true"/.test(row));
  check('the drop zone in a few words', /Drop files here to add them/.test(res) && !/Drop Word, PDF or Excel files here/.test(res));
  const at = SRC.indexOf('#liturgyServicePanel .svp-rows .sp-doc.sp-doc2, #liturgyServicePanel .svp-rows .sp-doc.sp-doc2:first-child { border: 2px solid #2b2419; border-radius: 12px; }');
  const was = SRC.indexOf('#liturgyServicePanel .svp-rows .sp-doc.sp-doc2 { gap: 6px; margin: 0; padding: 10px 12px; border: 0;');
  check('every file in the repository its own box with a thick dark edge, after the rule that drew them as one list',
    at !== -1 && was !== -1 && at > was && /#liturgyServicePanel \.svp-rows \{ display: flex; flex-direction: column; gap: 10px; padding: 12px; \}/.test(SRC) &&
    /#liturgyServicePanel \.svp-box \.sp-lcdcard \{ padding: 8px; border: 2px solid #2b2419;/.test(SRC));
  check('the row of dates and the window are styled; the window is over the page (z-index 10035) and a sheet from below on a phone',
    /\.svp-sun\.is-on \{ background: #1f5a37;/.test(SRC) && /\.llsp \{ position: fixed; inset: 0; z-index: 10035;/.test(SRC) &&
    /@media \(max-width: 600px\) \{\n    \.llsp \{ align-items: flex-end; padding: 0; \}/.test(SRC));
}

let summarised = false;
function summary() {
  if (summarised) return;
  summarised = true;
  setTimeout(() => {
    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    if (EXPECT_BROKEN) process.exit(fail > 0 ? 0 : 1);
    process.exit(fail ? 1 : 0);
  }, 20);
}
setTimeout(summary, 200);

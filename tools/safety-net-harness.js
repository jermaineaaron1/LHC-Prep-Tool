'use strict';
// Harness for the safety net under a service (gotcha 205). From the operator,
// 2026-12-22: "can you ensure that the liturgy ... will not be wiped out".
// Whatever takes a part or a section out of an order, the database keeps it
// for 60 days (migrations/2026-12-22_removed_parts_safety_net.sql), and the
// change log's "Recently removed" lists what is not in the service now, each
// with Put back.
//
//   1. The migration: triggers that keep, tables the page may only read.
//   2. Every write says who (x-lhc-who), when the device has a name.
//   3. What is listed (pure): once each, not what is here now, not what only
//      changed its id, a section's parts under it, newest first.
//   4. Put back: a part into its place, a song (waiting when its section is
//      gone), a section after the one it followed, with its parts; each id
//      forgotten as seen so the save writes it.
//   5. The window's wiring.
//
// USAGE
//   node tools/safety-net-harness.js
//   node tools/safety-net-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');
const MIG = path.join(__dirname, '..', 'migrations', '2026-12-22_removed_parts_safety_net.sql');

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
  if (startIdx < 0) throw new Error('function not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces while extracting: ' + name);
}
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

// ------------------------------------------------------------ 1. migration
console.log('\n1. The migration');
const mig = fs.existsSync(MIG) ? fs.readFileSync(MIG, 'utf8') : '';
check('a deleted part is kept whole, with its order, section and who', /after delete on public\.order_items\s+for each row execute function public\.lhc_keep_removed_item\(\)/.test(mig) &&
  /to_jsonb\(old\), public\.lhc_request_who\(\)\)/.test(mig) && /return old;/.test(mig));
check('a section that leaves an order\'s layout is kept with the sections before it',
  /after update of template on public\.orders\s+for each row\s+when \(old\.template -> 'sectionLayout' is distinct from new\.template -> 'sectionLayout'\)/.test(mig) &&
  /values \(new\.id, e ->> 'id', e, before, who\);/.test(mig) && /before := before \|\| to_jsonb\(e ->> 'id'\);/.test(mig));
check('...but not a layout that was or became none (a template that follows its order type)',
  /if olds is null or jsonb_typeof\(olds\) <> 'array' or news is null or jsonb_typeof\(news\) <> 'array' then\s+return new;/.test(mig));
check('the triggers run as the tables\' owner, with an empty search path', (mig.match(/security definer set search_path = ''/g) || []).length === 2);
check('the page may read them and nothing else', /on public\.order_items_removed for select\s+using \(true\);/.test(mig) &&
  /on public\.order_sections_removed for select\s+using \(true\);/.test(mig) && !/for (all|insert|update|delete)/.test(mig));
check('kept 60 days', (mig.match(/removed_at < now\(\) - interval '60 days'/g) || []).length === 2);
check('who is the x-lhc-who header, and a missing or broken header is nobody', /hdrs ->> 'x-lhc-who'/.test(mig) && /exception when others then\s+return '';/.test(mig));

// ------------------------------------------------------------ 2. who
console.log('\n2. Every write says who');
const ws = (SRC.match(/function withSave\(input, init\) \{[\s\S]*?\n    \}/) || [''])[0];
try {
  const mk = (stored) => new Function('SAVE', 'localStorage', 'Headers', ws + '\nreturn withSave;')(2,
    { getItem: () => stored }, class { constructor(h) { this.m = Object.assign({}, h || {}); } set(k, v) { this.m[k] = v; } });
  const a = mk(JSON.stringify({ name: 'Ádá Example' }))('https://x/rest/v1/order_items', { method: 'DELETE', headers: { apikey: 'k' } });
  check('a device with a name sends it, URI-encoded, beside the save version', a.headers.m['x-lhc-who'] === encodeURIComponent('Ádá Example') && a.headers.m['x-lhc-save'] === '2' && a.headers.m.apikey === 'k',
    JSON.stringify(a.headers.m));
  const b = mk(null)('https://x/rest/v1/order_items', { method: 'DELETE' });
  check('...a device with none sends no name', !('x-lhc-who' in b.headers.m) && b.headers.m['x-lhc-save'] === '2');
  const c = mk('{oops')('https://x/rest/v1/order_items', { method: 'DELETE' });
  check('...and a broken store never stops the write', c && c.headers && c.headers.m['x-lhc-save'] === '2' && !('x-lhc-who' in c.headers.m));
} catch (e) { check('the write wrapper could be run', false, e.stack); }

// ------------------------------------------------------------ 3. the list
console.log('\n3. What is listed');
let M = null;
try { M = new Function(fn('_rmWords') + fn('_rmModel') + '\nreturn _rmModel;')(); } catch (e) { check('the list could be built', false, e.stack); }
if (M) {
  const it = (id, type, sec, at, extra) => Object.assign({ item_id: id, item_type: type, section_id: sec, removed_at: at, removed_by: 'Ada', title: id,
    row_data: Object.assign({ id: id, item_type: type, section_id: sec, title: id, slides: [{ content: 'words of ' + id }] }, (extra || {}).rd || {}) }, extra && extra.top);
  const items = [
    it('L2', 'liturgy', 's1', '2026-12-21T10:05:00Z'),
    it('L2', 'liturgy', 's1', '2026-12-20T10:05:00Z'),               // an older removal of the same part
    it('L1', 'liturgy', 's1', '2026-12-21T10:04:00Z'),               // here now
    it('T7', 'content', 's1', '2026-12-21T10:03:00Z', { rd: { title: 'Note', slides: [{ content: 'Same words' }] }, top: { title: 'Note' } }),   // numbered again: still here
    it('L5', 'liturgy', 's1', '2026-12-21T10:02:00Z', { rd: { source_id: 'lit-9' } }),   // moved: its source is here
    it('S4', 'song', 's1', '2026-12-21T10:01:00Z', { rd: { source_id: 'song_x' } }),     // a copy still in that section
    it('S5', 'song', 'gone', '2026-12-21T10:00:00Z', { rd: { source_id: 'song_y' } }),   // its section is gone
    it('P1', 'liturgy', 's9', '2026-12-21T09:00:00Z'),                // a part of a removed section
    it('B1', 'blank', 's1', '2026-12-21T08:00:00Z')
  ];
  const secs = [{ section_id: 's9', section: { id: 's9', title: 'Holy Communion' }, before_ids: ['s1'], removed_at: '2026-12-21T09:00:01Z', removed_by: 'Ada' },
    { section_id: 's1', section: { id: 's1', title: 'Gathering' }, removed_at: '2026-12-01T09:00:00Z' }];
  const now = { ids: { L1: true }, secs: { s1: 'Gathering' }, parts: [
    { id: 'T8', itemType: 'content', title: 'Note', words: 'Same words', sectionId: 's1' },
    { id: 'L6', itemType: 'liturgy', sourceId: 'lit-9', sectionId: 's2' },
    { id: 'S9', itemType: 'song', sourceId: 'song_x', sectionId: 's1' }] };
  const rows = M(items, secs, now);
  check('each removed thing once, newest first; not what is here now, renumbered, moved or a copy still in its section; no blank pages',
    rows.map(r => r.kind + ':' + r.id).join() === 'item:L2,item:S5,section:s9', JSON.stringify(rows.map(r => r.kind + ':' + r.id)));
  const s9 = rows.filter(r => r.id === 's9')[0], s5 = rows.filter(r => r.id === 'S5')[0], l2 = rows[0];
  check('a removed section carries its parts; a section still here is not listed', s9 && s9.parts.map(p => p.id).join() === 'P1' && s9.title === 'Holy Communion');
  check('a part names its section; one whose section is gone is marked so', l2.secTitle === 'Gathering' && !l2.orphan && s5.orphan === true);
}

// ------------------------------------------------------------ 4. put back
console.log('\n4. Put back');
try {
  const W = {
    order: { id: 'o1', clearedSections: [{ sectionId: 's1', sourceId: 'lit-2' }, { sectionId: 's1', sourceId: 'lit-3' }],
      sectionLayout: [{ id: 's1', title: 'Gathering' }, { id: 's3', title: 'Sending' }],
      allItems: [{ id: 'A', sectionId: 's1', sortOrder: 1 }, { id: 'C', sectionId: 's1', sortOrder: 5 }, { id: 'Z', sectionId: 's3', sortOrder: 9 }] },
    songs: [], taken: {}, seen: { o1: { L2: true, S5: true, P1: true, A: true } }
  };
  const env = {
    W: W,
    SBQ: { _knownItems: W.seen, _itemFromRow: r => ({ id: r.id, itemType: r.item_type, sectionId: r.section_id || '', sortOrder: r.sort_order || 0, sourceId: r.source_id || '', title: r.title || '', slides: r.slides || [] }) },
    _absorbOrderItem: (x, sc) => sc.songs.push({ id: x.id, itemType: 'song', serviceSections: [x.sectionId], sectionId: x.sectionId }),
    _woEnsureLayout: () => W.order.sectionLayout,
    _lbdChange: f => f() !== false,
    _lbdIsActive: () => true, _woLcdInPage: () => false,
    _lbdUndoBanner: m => { W.banner = m; }, showToast: m => { W.toast = m; },
    _ologDraw: () => {}, _rmNow: () => ({}), _rmModel: () => W.rows
  };
  const names = Object.keys(env);
  const P = new Function(...names,
    'var currentOrderData = W.order, songOrderSections = W.songs, _woSongsTakenOutOfSections = W.taken, _ologUI = null;' +
    ['_woForgetSeen', '_rmFind', '_rmPutPart', '_rmCanEdit', '_rmPut', '_rmPutSection', '_rmRedraw'].map(fn).join('\n') +
    '\nreturn { ui: function(u) { _ologUI = u; }, put: _rmPut, sec: _rmPutSection };')(...names.map(n => env[n]));
  const row = (id, type, sec, so, src) => ({ item_id: id, row_data: { id: id, item_type: type, section_id: sec, sort_order: so, source_id: src || '' } });
  const rows = [
    { kind: 'item', id: 'L2', type: 'liturgy', title: 'Kyrie', secTitle: 'Gathering', row: row('L2', 'liturgy', 's1', 3, 'lit-2') },
    { kind: 'item', id: 'S5', type: 'song', title: 'Joy', orphan: true, row: row('S5', 'song', 'gone', 2) },
    { kind: 'section', id: 's2', title: 'Holy Communion', row: { section_id: 's2', section: { id: 's2', title: 'Holy Communion' }, before_ids: ['s0', 's1'] },
      parts: [{ kind: 'item', id: 'P1', type: 'liturgy', title: 'Words of Institution', row: row('P1', 'liturgy', 's2', 1) }] }
  ];
  W.rows = rows;
  P.ui({ rm: { rows: rows, items: [], sections: [] } });
  P.put('L2');
  check('a part goes back into its section where it stood (before the part that came after it)', W.order.allItems.map(x => x.id).join() === 'A,L2,C,Z', W.order.allItems.map(x => x.id).join());
  check('...forgotten as seen, so the save writes it; its section no longer noted as emptied of it',
    !W.seen.o1.L2 && W.seen.o1.A && JSON.stringify(W.order.clearedSections) === JSON.stringify([{ sectionId: 's1', sourceId: 'lit-3' }]) && /Kyrie.*is back in Gathering/.test(W.banner), W.banner);
  P.put('S5');
  check('a song whose section is gone goes back waiting for a section', W.songs.length === 1 && W.songs[0].serviceSections.length === 0 && W.taken.S5 === true && !W.seen.o1.S5);
  P.sec('s2');
  check('a section goes back after the section it followed, with its parts', W.order.sectionLayout.map(s => s.id).join() === 's1,s2,s3' &&
    W.order.allItems.some(x => x.id === 'P1' && x.sectionId === 's2') && !W.seen.o1.P1 && /Holy Communion.*is back with 1 part/.test(W.banner), W.order.sectionLayout.map(s => s.id).join());
  W.order.sectionLayout.splice(1, 1);
  const was = W.order.sectionLayout.length;
  rows[2].row.before_ids = ['nowhere'];
  P.sec('s2');
  check('...at the top when none of the sections before it is left', W.order.sectionLayout[0].id === 's2' && W.order.sectionLayout.length === was + 1);
  const n = W.order.sectionLayout.length;
  P.sec('s2');
  check('...and never twice', W.order.sectionLayout.length === n);
} catch (e) { check('put back could be run', false, e.stack); }
check('Put back needs the Liturgy Builder, never LCD Projection in the page (gotcha 35)',
  /if \(typeof _woLcdInPage === 'function' && _woLcdInPage\(\)\)/.test(fn('_rmCanEdit')) && /if \(!_lbdIsActive\(\)\)/.test(fn('_rmCanEdit')));

// ------------------------------------------------------------ 5. wiring
console.log('\n5. The window');
check('the change log lists Recently removed, and Escape goes back', /data-olog="removed"/.test(fn('_ologListHtml')) &&
  /U\.view === 'removed' \? _rmHtml\(U\)/.test(fn('_ologDraw')) && /else if \(act === 'removed'\) \{ U\.view = 'removed'; _ologDraw\(\); _rmLoad\(U\); \}/.test(fn('_ologClick')) &&
  /U\.view === 'file' \|\| U\.view === 'removed'/.test(fn('_ologKey')));
check('until the migration is run it says which file to run', /migrations\/2026-12-22_removed_parts_safety_net\.sql<\/b>/.test(fn('_rmHtml')) && /_ologMissing\(bad\)/.test(fn('_rmLoad')));
check('the names in it are read back from the header\'s encoding', /decodeURIComponent\(w\)/.test(fn('_rmWho')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);

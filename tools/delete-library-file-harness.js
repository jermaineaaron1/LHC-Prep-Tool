'use strict';
// Harness for deleting a file of the Liturgy Library from its menu
// (2026-12-29).
//
// From the operator, on a screenshot of a document's menu on a service's page
// (Preview, Rename, Change its year, Share), with "Delete" written under it:
// "please allow to delete added liturgy files".
//
//   1. The menu: Delete last and in red, for a document and an app file alike.
//   2. The question: what goes, and what stays.
//   3. The delete, run against a stand-in database: the row first, seen gone,
//      and only then the file -- never one another item uses, and never one
//      whose row the database kept.
//   4. Nothing puts a deleted item back; one the database kept is back.
//   5. The two ways in, and the page drawn again.
//
// USAGE
//   node tools/delete-library-file-harness.js
//   node tools/delete-library-file-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = SRC.split('\n');
const fn = n => {
  const re = new RegExp('^  function ' + n + '\\s*\\('), a = LINES.findIndex(l => re.test(l));
  if (a < 0) return '';
  if (/\}\s*$/.test(LINES[a]) && !/\{\s*$/.test(LINES[a])) return LINES[a];
  for (let i = a + 1; i < LINES.length; i++) if (LINES[i] === '  }') return LINES.slice(a, i + 1).join('\n');
  return '';
};
const line = re => (SRC.match(re) || [''])[0];

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '\n        ' + detail : '')); }
}
const J = JSON.stringify;
const tick = () => new Promise(r => setTimeout(r, 5));

const PAGE = ['spDocMenu', 'spDocAct', '_spDeleteSays', 'spDeleteDoc', '_litDelete', 'lfDelete', 'getItem', '_spKind', '_spGdocId'];
const CONSTS = [/  var SP_DOC_EXT = [^\n]*;/, /  var SP_DECK_EXT = [^\n]*;/, /  var SP_LIT_WORDS = [^\n]*;/].map(line).join('\n');

const STORE = 'https://x.supabase.co/storage/v1/object/public/Liturgy%20Files/';
const DOCS = () => [
  { id: 'gd', title: 'Watchnight Service 2026', type: 'liturgy', tags: ['link', 'liturgy-doc'], fileUrl: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWx/edit', fileName: 'edit', storageProvider: 'external', occasionId: 'watchnight', year: '2026' },
  { id: 'pdf', title: 'Watchnight 2024', type: 'liturgy', tags: ['liturgy-doc'], fileUrl: STORE + 'liturgy/1_w.pdf', fileName: 'w.pdf', storageProvider: 'supabase', storagePath: 'liturgy/1_w.pdf', occasionId: 'watchnight', year: '2024' },
  { id: 'dupA', title: 'Order', type: 'liturgy', tags: ['liturgy-doc'], fileUrl: STORE + 'liturgy/2_o.pdf', fileName: 'o.pdf', storageProvider: 'supabase', storagePath: 'liturgy/2_o.pdf', occasionId: 'watchnight', year: '2023' },
  { id: 'dupB', title: 'Order (copy)', type: 'liturgy', tags: ['liturgy-doc'], fileUrl: STORE + 'liturgy/2_o.pdf', fileName: 'o.pdf', storageProvider: 'supabase', storagePath: 'liturgy/2_o.pdf', occasionId: 'watchnight', year: '2023' },
  { id: 'pic', title: 'Candles', type: 'media', tags: [], fileUrl: STORE + 'liturgy/3_c.jpg', fileName: 'c.jpg', storageProvider: 'supabase', storagePath: 'liturgy/3_c.jpg', occasionId: 'watchnight', year: '2025' },
  { id: 'season', title: 'Wreath', type: 'media', tags: ['season:advent:2026'], fileUrl: STORE + 'liturgy/4_w.jpg', fileName: 'w.jpg', storageProvider: 'supabase', storagePath: 'liturgy/4_w.jpg', occasionId: 'advent', year: '2026' },
  { id: 'lnk', title: 'Prayer ideas', type: 'documents', tags: ['link'], fileUrl: 'https://example.org/prayers', fileName: 'prayers', storageProvider: 'external', occasionId: 'watchnight', year: '' },
  { id: 'txt', title: 'Call to Worship', type: 'liturgy', tags: [], fileUrl: '', content: 'L: Come', occasionId: 'watchnight', year: '' }
];

// The page's own functions over a stand-in database. db.mode: 'refuse' keeps
// the row and says nothing (a table's own rules), 'error' fails, 'gone' had it
// deleted by another device, 'blind' cannot be asked again.
function room(opts) {
  opts = opts || {};
  const log = [], els = {}, asked = [], db = { rows: DOCS().map(d => d.id), mode: opts.mode || '' };
  if (db.mode === 'gone') db.rows = [];
  const from = t => ({
    delete: () => ({ eq: (c, id) => ({ select: () => {
      log.push('row ' + t + ' ' + id);
      if (db.mode === 'error') return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } });
      if (db.mode === 'refuse' || db.mode === 'blind' || db.rows.indexOf(id) < 0) return Promise.resolve({ data: [], error: null });
      db.rows = db.rows.filter(x => x !== id);
      return Promise.resolve({ data: [{ id }], error: null });
    } }) }),
    select: () => ({ eq: (c, id) => { log.push('look ' + id); return Promise.resolve(db.mode === 'blind' ? { data: null, error: { message: 'timeout' } } : { data: db.rows.filter(x => x === id).map(x => ({ id: x })), error: null }); } })
  });
  const env = {
    document: { getElementById: id => els[id] || null, querySelectorAll: () => [] },
    window: { lhcAskDelete: o => { asked.push(o); return Promise.resolve(opts.no ? false : true); } },
    SBQ_LITURGY: { _sb: () => opts.offline ? null : { from } },
    deleteFromSupabase: p => log.push('file ' + p),
    saveItems: () => log.push('save'),
    showToast: (m, k) => log.push(k + ': ' + m),
    renderSidebarFolderTree: () => {}, renderOccasionItems: () => log.push('occasion drawn'), _mfRefresh: () => log.push('drawn'),
    _mfYearOf: it => it.year || '',
    _mfScope: it => (it.tags || []).some(t => /^season:/.test(t)) ? { kind: 'season' } : { kind: '' },
    _spFilesOf: id => (opts.made || {})[id] || [],
    _spRow: id => id === 'app' ? { id: 'app', title: 'Saved' } : null,
    _spFloat: (b, id, html, forId) => { els[id] = { innerHTML: html, getAttribute: k => k === 'data-for' ? forId : null }; },
    _spFloatClose: id => { delete els[id]; },
    _lfE: s => String(s), LL_SUNDAYS: {}, _sp: { occ: 'watchnight' },
    lfOpen: id => log.push('open ' + id), spRename: id => log.push('rename ' + id), mfEdit: id => log.push('label ' + id), lfShareItem: id => log.push('share ' + id),
    spYearMenu: () => {}, spPreviewReady: () => {}, spSundays: () => {}, spDeleteReady: id => log.push('app deleted ' + id),
    lfCloseViewer: () => log.push('preview closed')
  };
  const keys = Object.keys(env), bodies = PAGE.map(fn);
  if (!bodies.every(Boolean)) throw new Error('missing: ' + PAGE.filter((n, i) => !bodies[i]).join(', '));
  const R = new Function(...keys, 'items', '_spData', '_currentOccasion', CONSTS + '\nvar liturgyItems = items;\n' + bodies.join('\n') +
    '\nreturn { menu: spDocMenu, act: spDocAct, del: spDeleteDoc, view: lfDelete, says: _spDeleteSays, raw: _litDelete, get: getItem,' +
    ' ids: function() { return liturgyItems.map(function(x) { return x.id; }); }, reload: function(l) { liturgyItems = l; } };')(
    ...keys.map(k => env[k]), DOCS(), opts.data === undefined ? { occ: 'watchnight', svlGone: false } : opts.data, 'watchnight');
  return { R, log, els, asked, db };
}

(async () => {
  console.log('\n1. The menu');
  try {
    const { R, els, log } = room();
    const acts = h => (h.match(/data-act="(\w+)"/g) || []).map(x => x.slice(10, -1)).join(' ');
    R.menu({}, 'gd');
    const h = els.spDocMenu.innerHTML;
    check('a document\'s menu ends in Delete', acts(h) === 'preview rename year share del', acts(h));
    check('...in red, and nothing else is', (h.match(/is-danger/g) || []).length === 1 && /class="is-danger" data-act="del"[^>]*>.*?Delete<\/button>$/.test(h), h.slice(-220));
    R.menu({}, 'pic');
    check('a picture\'s or other file\'s menu has it too', acts(els.spDocMenu.innerHTML) === 'preview label year share del', acts(els.spDocMenu.innerHTML));
    delete els.spDocMenu;
    R.menu({}, 'app');
    check('an app file\'s Delete is red as well, and still its own', acts(els.spDocMenu.innerHTML) === 'apreview days ashare adel' && /class="is-danger" data-act="adel"/.test(els.spDocMenu.innerHTML));
    R.act({ getAttribute: () => 'adel' });
    check('...deleting the app file alone', J(log) === J(['app deleted app']), J(log));
  } catch (e) { check('the menu runs', false, e.stack); }
  check('the button that opens it says so', /title="Preview, rename, year, share, delete">/.test(fn('_spDocRow')));

  console.log('\n2. The question');
  try {
    const { R, asked, log } = room({ no: true, made: { gd: [{ id: 'a' }], pdf: [{ id: 'a' }, { id: 'b' }] } });
    R.menu({}, 'gd'); R.act({ getAttribute: () => 'del' });
    await tick();
    const q = asked[0] || {};
    check('Delete asks first, by the document\'s name and what it is', q.title === 'Delete this document?' && q.detail === 'Watchnight Service 2026', J(q));
    check('a Google Doc: only the link goes, the Doc stays', /^Only the link in this app goes\. The Google Doc itself stays in Google Drive\./.test(q.message), q.message);
    check('...its app file and the services using it stay', /The Liturgy App File made from it stays in this list, and services using it are not changed\./.test(q.message), q.message);
    check('...for everyone, and not to be undone', /This is for everyone, and it cannot be undone\.$/.test(q.message));
    check('Keep it changes nothing', J(log) === '[]' && R.ids().length === 8, J(log));
    R.del('pdf'); await tick();
    const p = asked[1];
    check('an uploaded one: its year when the name has not got it; no word of a link; two app files as two',
      p.detail === 'Watchnight 2024' && !/link/.test(p.message) && /^The Liturgy App Files made from it stay in this list, and services using them are not changed\./.test(p.message), J(p));
    R.del('dupA'); await tick();
    check('...and the year added to a name without one; no app file, no word of one', asked[2].detail === 'Order (2023)' && !/App File/.test(asked[2].message), J(asked[2]));
    R.del('pic'); R.del('season'); R.del('lnk'); R.del('txt'); await tick();
    const [pic, sea, lnk, txt] = asked.slice(3);
    check('a picture goes from Memories too', pic.title === 'Delete this file?' && /^It goes from Memories too\./.test(pic.message), J(pic));
    check('...one of a whole season, from every service of it', /^It goes from every service of its season, and from Memories\./.test(sea.message), J(sea));
    check('a link: not what it links to', lnk.title === 'Delete this link?' && /^Only the link in this app goes, not what it links to\./.test(lnk.message), J(lnk));
    check('a text for the LCD: services that have it keep it', txt.title === 'Delete this LCD material?' && /^Services that already have it keep their own copy\./.test(txt.message), J(txt));
    const far = room({ no: true, data: { occ: 'advent' } });
    far.R.del('pdf'); await tick();
    check('opened away from its service\'s page, how many app files is not known, and not said to be none',
      /^A Liturgy App File made from it stays, and services using one are not changed\./.test(far.asked[0].message), far.asked[0].message);
  } catch (e) { check('the question runs', false, e.stack); }

  console.log('\n3. The delete');
  try {
    let r = room();
    r.R.del('pdf'); await tick();
    check('the row first, then the file, then it is said, and the page drawn again',
      J(r.log) === J(['row liturgy_items pdf', 'file liturgy/1_w.pdf', 'success: Deleted “Watchnight 2024”', 'occasion drawn', 'drawn']), J(r.log));
    check('...gone from the database and from this device', r.db.rows.indexOf('pdf') < 0 && !r.R.get('pdf') && r.R.ids().length === 7);
    r = room();
    r.R.del('gd'); await tick();
    check('a Google Doc has no file of ours to delete', J(r.log.filter(x => /^file/.test(x))) === '[]' && !r.R.get('gd'), J(r.log));
    r = room();
    r.R.del('dupA'); await tick();
    check('a file another item uses stays', J(r.log.filter(x => /^file/.test(x))) === '[]' && !r.R.get('dupA') && !!r.R.get('dupB'), J(r.log));
    r.R.del('dupB'); await tick();
    check('...and goes with the last of them', J(r.log.filter(x => /^file/.test(x))) === J(['file liturgy/2_o.pdf']), J(r.log));
    r = room({ mode: 'gone' });
    r.R.del('pdf'); await tick();
    check('one another device deleted already is simply gone', r.log.indexOf('success: Deleted “Watchnight 2024”') > 0 && !r.R.get('pdf'), J(r.log));
  } catch (e) { check('the delete runs', false, e.stack); }

  console.log('\n4. What the database kept is kept');
  try {
    for (const [mode, why] of [['refuse', 'it is still there'], ['error', 'Failed to fetch'], ['blind', 'timeout']]) {
      const r = room({ mode });
      r.R.del('pdf'); await tick();
      check('a delete ' + (mode === 'refuse' ? 'refused' : mode === 'error' ? 'that failed' : 'nobody could check') + ': its file is not touched, it is back where it was, and it says so',
        !r.log.some(x => /^file/.test(x)) && !r.log.some(x => /^success/.test(x)) && r.log.indexOf('error: Could not delete it: ' + why) > 0 && J(r.R.ids()) === J(DOCS().map(d => d.id)), J(r.log) + J(r.R.ids()));
    }
    const off = room({ offline: true });
    off.R.del('pdf'); await tick();
    check('with no database at all, the same', !off.log.some(x => /^file/.test(x)) && off.log.indexOf('error: Could not delete it: the database cannot be reached') === 0 && !!off.R.get('pdf'), J(off.log));
    const r = room();
    const p = r.R.raw('pdf');
    check('while the database is asked it is off the list, so a save waiting cannot write it back', !r.R.get('pdf'));
    r.R.reload(DOCS());
    await p;
    check('...nor a list read before it went', !r.R.get('pdf') && r.R.ids().length === 7);
  } catch (e) { check('what is kept runs', false, e.stack); }

  console.log('\n5. The ways in');
  try {
    const r = room();
    r.R.view('pdf'); await tick();
    check('the preview window\'s Delete is the same one', r.log[0] === 'preview closed' && r.asked.length === 1 && r.asked[0].title === 'Delete this document?' && !r.R.get('pdf'), J(r.log));
  } catch (e) { check('the preview\'s delete runs', false, e.stack); }
  check('red on the menu', /\.pl-menu button\.is-danger, \.pl-menu button\.is-danger i \{ color: #b42318; \}/.test(SRC));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
    console.log('--expect-broken: failures above are the expected ones');
    process.exit(0);
  }
  process.exit(fail ? 1 : 0);
})();

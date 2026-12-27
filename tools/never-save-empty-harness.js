'use strict';
// Harness: nothing saves "empty" over saved material (gotcha 181).
//
// WHY THIS EXISTS
// The operator (2026-12-16), after a whole service's liturgy was emptied and
// restored from the change log: "make sure the whole deleting out of nowhere
// never happens again. Make sure over LCD, Liturgy library, Songbook doesn't
// ever override saved material with empty." Gotcha 169 closed the path that
// did it. A sweep of every write found more of the same shape -- a read that
// failed, or never happened, taken for "nothing", and a write of that nothing
// over what is stored. Each is run here against a stand-in database that can
// be told to fail.
//
// USAGE
//   node tools/never-save-empty-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function block(re) {
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fn = name => block(new RegExp('^\\s*function ' + name + '\\s*\\('));
const method = name => { const b = block(new RegExp('^\\s*' + name + ': function\\s*\\(')); return b ? b.replace(/,\s*$/, '') : null; };
const has = re => re.test(LF);

if (EXPECT_BROKEN) {
  if (!fn('_occMerge')) { console.log('--expect-broken: no write is guarded against empty, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the guards are there.'); process.exit(1);
}
if (!fn('_occMerge')) { console.log('FAIL  _occMerge is missing'); process.exit(1); }

// A stand-in database: tables of rows; any step can be told to fail.
function makeDb(tables, failing) {
  const log = [];
  const F = failing || {};
  const match = (row, filters) => filters.every(([op, c, v]) =>
    op === 'eq' ? row[c] === v : op === 'is' ? (row[c] == null) === (v === null) : op === 'in' ? v.indexOf(row[c]) >= 0 : op === 'neq' ? row[c] !== v : true);
  function from(name) {
    const q = { name, filters: [], kind: 'select', single: false };
    const api = {
      select() { if (q.kind === 'insert' || q.kind === 'upsert') q.back = true; else q.kind = 'select'; return api; },
      insert(r) { q.kind = 'insert'; q.rows = [].concat(r); return api; },
      upsert(r) { q.kind = 'upsert'; q.rows = [].concat(r); return api; },
      update(p) { q.kind = 'update'; q.patch = p; return api; },
      delete() { q.kind = 'delete'; return api; },
      eq(c, v) { q.filters.push(['eq', c, v]); return api; },
      neq(c, v) { q.filters.push(['neq', c, v]); return api; },
      is(c, v) { q.filters.push(['is', c, v]); return api; },
      in(c, v) { q.filters.push(['in', c, v]); return api; },
      gte() { return api; }, lte() { return api; }, order() { return api; }, range() { return api; }, limit() { return api; },
      maybeSingle() { q.single = true; return api; },
      then(res, rej) {
        log.push(q);
        const t = tables[name] || (tables[name] = []);
        const key = name + ':' + q.kind;
        let ans;
        if (F[key]) ans = { error: { message: name + ' ' + q.kind + ' failed' } };
        else if (q.kind === 'select') { const rows = t.filter(r => match(r, q.filters)); ans = { data: q.single ? (rows[0] || null) : rows }; }
        else if (q.kind === 'insert') { const made = q.rows.map((r, i) => Object.assign({ id: 'n' + (t.length + i) }, r)); t.push(...made); ans = { data: made }; }
        else if (q.kind === 'upsert') { q.rows.forEach(r => { const id = r.id != null ? 'id' : Object.keys(r)[0]; const i = t.findIndex(x => x[id] === r[id]); if (i >= 0) t[i] = Object.assign({}, t[i], r); else t.push(Object.assign({}, r)); }); ans = { data: q.rows }; }
        else if (q.kind === 'update') { t.forEach(r => { if (match(r, q.filters)) Object.assign(r, q.patch); }); ans = { data: t.filter(r => match(r, q.filters)) }; }
        else if (q.kind === 'delete') { const keep = t.filter(r => !match(r, q.filters)); q.deleted = t.length - keep.length; t.length = 0; t.push(...keep); ans = { data: [] }; }
        return Promise.resolve(ans).then(res, rej);
      },
    };
    return api;
  }
  return { from, log, tables };
}

(async () => {
  console.log('\n1. An order\'s template: never written whole over one that could not be read');
  const SBQsrc = ['_tplJson', '_tplPlain', '_tplMerge', '_tplWithStored'].map(method);
  check('the template helpers are there', SBQsrc.every(Boolean));
  const mkSBQ = () => new Function('var SBQ = { _tplBase: {}, ' + SBQsrc.join(',\n') + ' }; return SBQ;')();
  let SBQ = mkSBQ();
  let db = makeDb({ orders: [{ id: 'o1', template: { sectionLayout: [1, 2], medleys: ['m'] } }] }, { 'orders:select': true });
  let row = { template: {} };
  let m = await SBQ._tplWithStored(db, 'o1', row);
  check('a read that failed: the template is left out of the save', [('template' in row), m.skipped], [false, true]);
  db = makeDb({ orders: [{ id: 'o1', template: { sectionLayout: [1, 2], medleys: ['m'] } }] });
  row = { template: { sectionLayout: [1, 2], medleys: ['m', 'n'] } };
  SBQ._tplBase.o1 = { sectionLayout: [1, 2], medleys: ['m'] };
  m = await SBQ._tplWithStored(db, 'o1', row);
  check('a read that landed: merged as before', row.template, { sectionLayout: [1, 2], medleys: ['m', 'n'] });
  const saveOrder = method('saveOrder') || '';
  check('saveOrder notes the template only when one was written', /if \(ok && orderRow\.template\) SBQ\._tplNote\(id, orderRow\.template\);/.test(saveOrder));
  check('an update writes no blank title, kind, date or maker over the saved ones',
    /if \(!_isNewOrder\) \{\n\s*if \(!payload\.title\) delete orderRow\.title;\n\s*if \(!payload\.type\) delete orderRow\.type;\n\s*if \(!payload\.serviceDate\) delete orderRow\.service_date;\n\s*if \(!payload\.createdDate\) delete orderRow\.created_date;\n\s*if \(!payload\.createdBy\) delete orderRow\.created_by;/.test(saveOrder));
  check('a count of the stored items that could not be read deletes none',
    /if \(!cr \|\| cr\.error \|\| typeof cr\.count !== 'number'\) \{[\s\S]{0,200}return \{ __itemsPreserved: -1 \};\n\s*\}\n\s*var existing = cr\.count;/.test(saveOrder));
  const addFromFinder = fn('addSongToOrderFromFinder') || '';
  check('Song Finder\'s Add to order saves the order as just read: its template and its inbox',
    /var stored = result\.order;/.test(addFromFinder) && /template: stored\.template,/.test(addFromFinder) && /mediaLinks: Array\.isArray\(stored\.mediaLinks\)/.test(addFromFinder) && !/template: order\.template \|\| \{\}/.test(addFromFinder));

  console.log('\n2. The Liturgy Library\'s folders and items: what changed here, nothing else');
  const litEnv = new Function('db', `
    var SBQ_LITURGY = { _sb: function() { return db; }, ${method('_itemToRow')}, ${method('saveFolders')}, ${method('saveAllItems')} };
    var liturgyFolders = {}, liturgyItems = [];
    var _litFolderSnap = null, _litItemSnap = null;
    ${fn('_litFolderRows')}
    ${fn('_litNoteFolders')}
    ${fn('_litItemJson')}
    ${fn('_litNoteItems')}
    ${fn('_litItemsChanged')}
    return { S: SBQ_LITURGY, setF: function(f) { liturgyFolders = f; }, noteF: _litNoteFolders, snapF: function() { return _litFolderSnap; },
             setI: function(i) { liturgyItems = i; }, noteI: function() { _litItemSnap = null; _litNoteItems(liturgyItems); }, changed: _litItemsChanged };`);
  db = makeDb({ liturgy_folders: [{ id: 'a', category: 'prayer', name: 'A', parent_id: null, sort_order: 0 }, { id: 'b', category: 'prayer', name: 'B', parent_id: null, sort_order: 1 }, { id: 'd', category: 'prayer', name: 'D', parent_id: null, sort_order: 2 }, { id: 'x', category: 'liturgy', name: 'X (another device)', parent_id: null, sort_order: 0 }] });
  let E = litEnv(db);
  await E.S.saveFolders({ prayer: [], scripture: [], liturgy: [], media: [], documents: [] }, null);
  check('never read, and nothing in memory: no folder is deleted', db.tables.liturgy_folders.map(r => r.id), ['a', 'b', 'd', 'x']);
  E.setF({ prayer: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'd', name: 'D' }] }); E.noteF();
  db.log.length = 0;
  await E.S.saveFolders({ prayer: [{ id: 'a', name: 'A renamed' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }] }, E.snapF());
  check('read once: the renamed and the new are written, the one removed here deleted', db.tables.liturgy_folders.map(r => r.id + ':' + r.name).sort(), ['a:A renamed', 'b:B', 'c:C', 'x:X (another device)']);
  check('  and a folder another device made since is left alone', db.tables.liturgy_folders.some(r => r.id === 'x'));
  check('  only those two are written: an unchanged folder is not written back', [].concat.apply([], db.log.filter(q => q.kind === 'upsert').map(q => q.rows.map(r => r.id))), ['a', 'c']);
  check('  no delete of everything', !db.log.some(q => q.kind === 'delete' && q.filters.some(f => f[0] === 'neq')));
  const items = [{ id: 'i1', type: 'prayer', title: 'One', content: 'words' }, { id: 'i2', type: 'prayer', title: 'Two', content: 'more' }];
  E.setI(items); E.noteI();
  check('items unchanged since they were read: none written', E.changed(items).length, 0);
  const edited = [{ id: 'i1', type: 'prayer', title: 'One', content: 'words, edited' }, items[1], { id: 'i3', type: 'prayer', title: 'New' }];
  check('one edited and one new: only those two', E.changed(edited).map(i => i.id), ['i1', 'i3']);
  check('the save writes only the changed items', /var cleanItems = _litItemsChanged\(stripItemsForBackend\(liturgyItems\)\);\n\s*if \(!cleanItems\.length\) \{ _savePending = false; return; \}/.test(LF));
  check('both reads note what they read', (LF.match(/_litItemSnap = null; _litNoteItems\(liturgyItems\);/g) || []).length === 2 && (LF.match(/\n\s*_litNoteFolders\(\);\n/g) || []).length >= 2);
  check('a duplicated item\'s file is kept while the other copy uses it', /var _shared = !!item\.storagePath && liturgyItems\.some\(function\(o\) \{ return o && o\.id !== id && o\.storagePath === item\.storagePath; \}\);\n\s*if \(!_shared && item\.storagePath && /.test(LF));

  console.log('\n3. Occasion data: read, merged, then written');
  const occMerge = new Function(fn('_occMerge') + '\nreturn _occMerge;')();
  const stored = { notes: 'Pastor brings the candles', planningNotes: [{ id: 'n1', text: 'Book the hall' }, { id: 'n2', text: 'Order flowers' }], guide: { steps: 3 }, folders: { f1: { planningNotes: [{ id: 'p1', text: 'one' }] } } };
  const fresh = { notes: '', specialElements: [{ id: 'baptism', label: 'Baptism', icon: 'x', checked: false, custom: false }] };
  let out = occMerge(Object.assign({}, fresh, { planningNotes: [{ id: 'n9', text: 'typed here' }] }), stored, undefined, false);
  check('never read, a note typed here: every stored note kept, the new one added', out.planningNotes.map(n => n.id), ['n1', 'n2', 'n9']);
  check('  the stored notes text is not replaced by an empty one', out.notes, 'Pastor brings the candles');
  check('  the guide and the folders stay', [out.guide, out.folders], [stored.guide, stored.folders]);
  const base = JSON.parse(JSON.stringify(stored));
  out = occMerge(Object.assign({}, base, { notes: '' }), stored, base, true);
  check('read before, notes cleared here on purpose: cleared', out.notes, '');
  const there = JSON.parse(JSON.stringify(stored)); there.planningNotes.push({ id: 'n3', text: 'from another device' });
  const here = JSON.parse(JSON.stringify(base)); here.planningNotes = here.planningNotes.filter(n => n.id !== 'n1');
  out = occMerge(here, there, base, true);
  check('a note taken out here and one added elsewhere: both kept as meant', out.planningNotes.map(n => n.id), ['n2', 'n3']);
  const there2 = JSON.parse(JSON.stringify(stored)); there2.guide = { steps: 4 };
  out = occMerge(JSON.parse(JSON.stringify(base)), there2, base, true);
  check('a change made elsewhere since this device read it is kept', out.guide, { steps: 4 });
  check('the save reads what is stored first, and writes the merge', /sb\.from\('liturgy_occasion_data'\)\.select\('data'\)\.eq\('occasion_id', occasionId\)\.maybeSingle\(\)/.test(fn('_occSaveMerged') || '') && /var merged = stored \? _occMerge\(data, stored, base, base !== undefined\) : data;/.test(fn('_occSaveMerged') || ''));
  check('  and a read that failed writes nothing (tried again, then given up)', /if \(!r \|\| r\.error\) \{ again\(/.test(fn('_occSaveMerged') || '') && /nothing was written over it/.test(fn('_occSaveMerged') || ''));

  console.log('\n4. Choir parts: a read that failed is not "none"; a replace never loses');
  const vlSrc = (() => { const a = LF.indexOf('var SBQ_VOICE_LINES = {'), b = LF.indexOf('window.SBQ_VOICE_LINES = SBQ_VOICE_LINES;'); return LF.slice(a, b); })();
  const VLload = (dbx) => new Function('window', 'SBQ_SONGS', 'CustomEvent', vlSrc + '\nreturn SBQ_VOICE_LINES;')(
    { lhcChoirBook: () => '', lhcVoiceLines: { rematch: (o, n) => { const m = {}; o.forEach((r, i) => { if (n[i]) m[r.id] = n[i].id; }); return m; }, sectionRename: () => null }, dispatchEvent() {} },
    { _sb: () => dbx, updateFields: () => Promise.resolve({}) }, function() {});
  const lines = () => [{ id: 1, song_id: 'S', part: 'All', text: 'Silent night', section: 'V1', sort_order: 0, book: null }, { id: 2, song_id: 'S', part: 'Men', text: 'Holy night', section: 'V1', sort_order: 1, book: null }];
  db = makeDb({ song_voice_lines: lines(), song_recordings: [{ id: 't1', song_id: 'S', line_id: 1 }] }, { 'song_voice_lines:select': true });
  let VL = VLload(db);
  check('a read that failed, as display: no parts shown (as before)', await VL.forSong('S'), []);
  let err = null; await VL.forSong('S', undefined, true).catch(e => { err = e; });
  check('  strict, for a write\'s check: it rejects', !!err);
  check('the write\'s checks ask strictly', /return window\.SBQ_VOICE_LINES\.forSong\(base, undefined, true\)\.then\(function\(stored\) \{/.test(fn('_sbVoiceWrite') || ''));
  err = null; await VL._replaceIn(db, 'S', [{ part: 'All', text: 'New' }], null).catch(e => { err = e; });
  check('a replace whose read of the lines failed changes nothing', [!!err, db.tables.song_voice_lines.length], [true, 2]);
  db = makeDb({ song_voice_lines: lines(), song_recordings: [{ id: 't1', song_id: 'S', line_id: 1 }] }, { 'song_voice_lines:insert': true });
  VL = VLload(db);
  err = null; await VL._replaceIn(db, 'S', [{ part: 'All', text: 'Silent night' }], null).catch(e => { err = e; });
  check('a replace whose insert failed keeps the old lines (it used to have deleted them)', [!!err, db.tables.song_voice_lines.map(r => r.id)], [true, [1, 2]]);
  db = makeDb({ song_voice_lines: lines(), song_recordings: [{ id: 't1', song_id: 'S', line_id: 1 }] });
  VL = VLload(db);
  await VL._replaceIn(db, 'S', [{ part: 'All', text: 'Silent night' }, { part: 'Men', text: 'Holy night' }], null);
  const kinds = db.log.filter(q => q.name === 'song_voice_lines' && q.kind !== 'select').map(q => q.kind);
  check('a replace that lands: the new lines go in first, the old come out after', kinds.slice(0, 2), ['insert', 'delete']);
  check('  the old ones deleted by their ids, nothing else', db.log.find(q => q.kind === 'delete' && q.name === 'song_voice_lines').filters, [['in', 'id', [1, 2]]]);
  check('  the take moved onto its new line before the old one went', db.tables.song_recordings[0].line_id, db.tables.song_voice_lines[0].id);
  check('  and only the new lines are left', db.tables.song_voice_lines.map(r => r.text), ['Silent night', 'Holy night']);

  console.log('\n5. The Songbook\'s other writes');
  const fresh2 = (w) => new Function('window', 'STATE', fn('_sbDsFresh') + '\nreturn _sbDsFresh;')(w, w.STATE);
  const lib = { id: 'S', display_style: { cached: true } };
  const W = (ans) => ({ STATE: { songs: [lib] }, _supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(ans) }) }) }) } });
  err = null; await fresh2(W({ error: { message: 'down' } }))('S').catch(e => { err = e; });
  check('display_style: a fresh read that failed rejects, never the cache', !!err);
  await fresh2(W({ data: { display_style: { chordBook: { cards: [1] } } } }))('S');
  check('  a read that landed is taken', lib.display_style, { chordBook: { cards: [1] } });
  check('the projection\'s settings are pushed only once the stored ones were read',
    /if \(_sbProjHydratedFor !== ownerId\) return;/.test(fn('_sbProjPushSettings') || '') && /if \(_sbProjHydratedFor !== ownerId\) return;/.test(fn('_sbProjPushSettingsNow') || ''));
  const held = fn('_sbStandaloneHeld') || '';
  check('a songbook opened from a failed read holds its saves', /if \(!_sbStandaloneId \|\| !_sbStandaloneUnread\) return false;/.test(held) && /return true;/.test(held));
  check('  the template', /if \(_sbStandaloneHeld\(\)\) return;/.test(fn('_sbPersistStandaloneTemplate') || ''));
  check('  the full save', /if \(_sbStandaloneId\) \{\n\s*if \(_sbStandaloneHeld\(\)\) \{ sbSetSaveStatus\(''\); return; \}/.test(LF));
  check('  the songs\' quick save', /if \(_sbStandaloneHeld\(\)\) \{ sbSetSaveStatus\(null\); return; \}/.test(fn('sbAutoSave') || ''));
  check('  a failed read of the order holds it, a row not made yet does not', /if \(!\/\^Order not found\/\.test\(String\(\(e && e\.message\) \|\| e\)\)\) _sbStandaloneUnread = true;/.test(LF));
  check('  the list read from this device (the stored one failed) holds it', /if \(sb && mine\(\)\) _sbListFromDevice = true;\n\s*return sb \|\| null;/.test(LF) && /_sbStandaloneUnread = !!_sbListFromDevice;/.test(LF));

  console.log('\n6. The Prayer of the Day put back by Remove');
  const unuse = new Function(fn('_spRefKey') + '\n' + fn('_spUnusePlan') + '\nreturn _spUnusePlan;')();
  const rec = { prayer: { text: 'Stir up our hearts', was: null, unknown: true }, readings: [], songs: 0 };
  const pl = unuse(rec, 'Special', {}, 'Stir up our hearts');
  check('what was there before Use could not be read: Remove leaves the prayer', [pl.pray, pl.prayUnknown], [null, true]);
  const pl2 = unuse({ prayer: { text: 'Stir up our hearts', was: null }, readings: [], songs: 0 }, 'Special', {}, 'Stir up our hearts');
  check('  known to have been none: taken off as before', !!pl2.pray);
  check('Use reads the prayer strictly and notes "unknown"', /SBQ_PRAYERS\.get\(row\.key, \{ fresh: true, strict: true \}\)\.catch\(function\(\) \{ return \{ __unread: true \}; \}\)/.test(LF) && /if \(unknown\) prayRec\.unknown = true;/.test(LF));
  check('  and the order keeps it', /unknown: useRec\.prayer\.unknown \? true : undefined/.test(LF));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();

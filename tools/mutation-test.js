'use strict';
// Does the test suite actually have teeth?
//
// WHY THIS EXISTS
// A harness that cannot fail is worse than no harness: it reports green and
// nobody looks at that area again. Two were found in one morning.
//
//   chord-alignment-harness    an assertion was handed an array where it
//                              wanted a boolean, so it passed against source
//                              holding three conflicting colours
//
//   blank-slide-harness        it tested _prunedSlides thoroughly in
//                              isolation and never checked that anything
//                              CALLED it. Removing the guard from the write
//                              path left the harness entirely green -- it
//                              would have let a blank slide reach a Sunday
//                              service with the suite reporting success
//
// Neither was visible by reading the harness. Both were obvious the moment
// the guarded behaviour was actually broken.
//
// HOW IT WORKS
// Each case breaks one guarded behaviour in a COPY of Index.html, runs the
// harness against the copy, and requires a non-zero exit. The real file is
// never written to.
//
// A mutation that changes nothing is reported as a failure too, not skipped:
// an anchor that has moved proves nothing, and silently passing would be the
// same false comfort this tool exists to catch.
//
// WHAT THIS STILL CANNOT REACH
//
// It mutates Index.html and nothing else, so a harness reading a file under
// app/api is beyond it however many cases are listed below:
//
//   calendar-pending-harness   reads app/api/calendar/route.ts
//   route-url-guard-harness    reads route files too
//   scan-text-tests            reads app/api/parse-song-sheet/route.ts
//   multipage-scan-harness     its route section, for the same reason
//
// Three more have no case here and are not in `npm run check` either, so
// nothing runs them at all, let alone mutates them: autosuggest-skip,
// duty-pairing and duty-settings-audit. That is a different gap from this
// one and is not fixed by adding cases.
//
// Those assertions are not worthless -- they bite on a real edit to the
// route, and the multipage ones were proved by hand -- but nothing here
// exercises them, so a green run below says nothing about them.
//
// One related problem was fixed rather than documented: scan-field-contract
// read Index.html from a hardcoded path and ignored the file it was handed,
// so every mutation aimed at it was a guaranteed false pass. It takes an
// argument now. Worth checking for in any new harness.
//
// IT RUNS AS PART OF `npm run check`, AND LAST
//
// It was kept out at first because it runs every harness again over a 5MB
// file, and while chord-alignment-harness alone took 127 seconds that came
// to roughly six minutes. `check` has to stay fast enough that people run it
// before committing, so the choice then was right.
//
// That harness is now 105 ms and the whole mutation pass is about 3 seconds
// on top of a 9 second suite, so there is no longer anything to trade off.
// It earned the place: it is what caught the @media-nested rule a rewrite
// had silently stopped guarding, and the line of JavaScript the chord
// harness was counting as a CSS rule.
//
// Last in the chain on purpose. A harness that is failing against real
// source should say so in its own words first; this tool would also go red,
// but "a mutation was caught" is a confusing way to hear it.
//
// USAGE
//   npm run check     # includes this, at the end
//   npm run mutate    # this on its own
//   node tools/mutation-test.js
//
// Exit code 0 = every mutation was caught, 1 = at least one went unnoticed.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8');
const TMP = path.join(os.tmpdir(), 'lhc-mutant-' + process.pid + '.html');

// [harness, what is being broken, the edit]
// The cleanup line, as it appears after each of those comments.
const CLEANUP = '\r\n    paths.forEach(function(p) { try { deleteFromSupabase(p); } catch (e) {} });';

// Source fragments the cases below replace. Kept up here because each must
// match the RAW file, CRLF and comment alignment included, and a near-miss
// would silently mutate nothing and report the harness as asleep.
const SKIP_PSEUDO = "    if (/^standalone_/.test(it.order_id)) return;          // a songbook, not an order";
const SKIP_SEEN   = '    if (seen[pair]) return;                                // same order, counted once';
const ORDER_CMP   = '      return (b.orderCount - a.orderCount)\r\n          || (b.songbookCount - a.songbookCount)';
const SB_CLEANUP_HEAD = "      return SBQ.deleteOrder('standalone_' + id).catch(function(e) {";
const SB_CLEANUP_ALL  = SB_CLEANUP_HEAD +
  "\r\n        console.warn('Songbook ' + id + ': its stored work was not removed:', e && e.message);" +
  '\r\n      });';

const CRLF = SRC.includes('\r\n') ? '\r\n' : '\n';
const BSL = String.fromCharCode(92);

// Shared link -> song. Two of these are not hypothetical: they were real
// fixes, made by hand and never written down, and both were silently lost
// when the work was rebuilt on a newer master. Nothing went red.
const DESPACED   = "        if (x.replace(/ /g, '') === y.replace(/ /g, '')) return true;" + CRLF;
const SCRIBE_GUARD = '      if (!window.lhcLinkIsSongCandidate(url)) return false;' + CRLF;
const ANY_SCRIPT = "          .replace(/[^" + BSL + "p{L}" + BSL + "p{N}]+/gu, ' ')";
const TYPO_LATIN = "        var typoable = /^[a-z0-9 ]+$/;" + CRLF +
  '        if (typoable.test(x) && typoable.test(y) && Math.max(x.length, y.length) <= 24) {';
const CLEAN_NOISE = "        s = s.replace(noise, '');";

const SET_REF   = '        return SBQ_READINGS.setReference(dateStr, entry.idx, canonical);';
const SAVE_SLOT = '        SBQ_LECTIONARY.saveSlot(dateStr, entry.idx, { reference: canonical });';
// Two copies of this line exist, the sidebar's and the strip's; the mutation
// below takes the SECOND, which is the strip.
const STRIP_BTN = '<button class="lit-nav-occ-btn" data-libfilter="dashboard" onclick="LiturgyModule.selectOccasion(null)" title="Readings">';

// The loose-comparison line, as it appears in the source: \u2010 there is the
// literal escape, not the character, so these are written raw.
const NORM_LINE  = String.raw`    var norm = function(s) { return s.toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/[\s,.]+/g, ''); };`;
const LOOSE_LINE = String.raw`    var norm = function(s) { return s.toLowerCase().replace(/[0-9:,.\-\s]+/g, ''); };`;

const SORTED_RANGE = '        var dates = entries.map(function(e) { return e.date; }).sort();\r\n' +
                     '        var from = dates[0], to = dates[dates.length - 1];';
const POSITIONAL_RANGE = '        var from = entries[0].date, to = entries[entries.length - 1].date;';

// The one line that decides what a reset would change, and three ways of
// getting it wrong.
const PLAN_LINE = "      if (was && cur !== was) plan.push({ idx: i, label: slot.label, from: cur || '(empty)', to: was });";
const PLAN_CLEARS_BLANK = "      if (cur !== was) plan.push({ idx: i, label: slot.label, from: cur || '(empty)', to: was });";
const PLAN_REWRITES_ALL = "      if (was) plan.push({ idx: i, label: slot.label, from: cur || '(empty)', to: was });";
const PLAN_NEVER_FIRES  = '      if (false) plan.push({ idx: i, label: slot.label, from: cur, to: was });';
// customConfirm appears all over the file; this is the one in the reset.
const RESET_ASK =
  "      var ask = (typeof window.customConfirm === 'function')\r\n" +
  "        ? window.customConfirm('Reset to ' + found.src.fileName + '?', detail)\r\n" +
  '        : Promise.resolve(window.confirm(detail));';
const ORDER_FILL =
  "          if (serviceDate && typeof fillReadingsFromRoster === 'function') {\r\n" +
  '            fillReadingsFromRoster({ dateStr: serviceDate, quiet: true });\r\n' +
  '          }\r\n';

// getRange's window filter, as it reads now: three lines, comparing the
// date part of a service key rather than the key itself.
const WINDOW_FILTER =
  '          if (!iso) return;' + CRLF +
  '          var day = SBQ_READINGS.keyDate(iso);' + CRLF +
  '          if (day < SBQ_READINGS.keyDate(fromIso) || day > SBQ_READINGS.keyDate(toIso)) return;';
const WHOLE_KEY_FILTER = '          if (!iso || iso < fromIso || iso > toIso) return;';

// The Bible Browser's editable title box, and the one function all three of
// its save paths now ask for it. In reading-slot mode that box IS the
// reference that reaches the roster, there being no second field.
const CHOSEN_TYPED =
  "    var typed = titleInput ? String(titleInput.value == null ? '' : titleInput.value).trim() : '';";
const CHOSEN_RETURN =
  '    return typed || (bbState.passage && bbState.passage.reference) || fallback;';
const SLOT_REF = "    var reference = bbChosenTitle('');";
const SLOT_CACHE_KEY = '    _passageTextCache[bbNormaliseReference(reference)] = {';
// Two copies of this line exist, the library's and the service order's;
// replace() below takes the FIRST, which is the library.
const LIB_TITLE = "    var title = bbChosenTitle('Scripture');";
// The pre-fill: what the title box is filled WITH when a passage arrives.
// Tidying the suggestion is what fixes the default path, since most people
// save the reference the dialog already put in front of them.
const PREFILL =
  '        if (titleInput) titleInput.value = bbSuggestedTitle(result.reference || reference);';
const SUGGEST_BODY =
  "    return String(ref == null ? '' : ref).replace(/^(\\s*)Psalms(\\s+\\d)/, '$1Psalm$2');";

// Four harnesses that ran on every commit with nothing proving they could
// fail. Each anchor below is the one line carrying the behaviour its harness
// is there to defend, so breaking it breaks a check rather than a signature.
const BRAND_GREEN = '--brand: #188e44;';
const WATCHNIGHT_KEY = "dateStr:'Dec 31 PM'";
const SHUFFLE_SALT = 'var _shuffleSalt = Math.random()';
const SHUFFLE_HASH = 'var h = 2166136261 ^ Math.floor(_shuffleSalt * 4294967295);';
const PAIRING_ANSWERED = '      if (answered) return;';

const CASES = [
  ["paste-chord-chart-harness.js", "a line of spaces no longer starts a new line",
    s => s.replace("    if (!t) { flush(); expect = 'lyric'; continue; }", "    if (!t) { expect = 'lyric'; continue; }")],
  ["paste-chord-chart-harness.js", "a chord after a space no longer starts a line",
    s => s.replace("      if (/^\\s/.test(raw)) flush();\r\n", "")],
  ["paste-chord-chart-harness.js", "the first chunk of a line is read as a chord when it looks like one",
    s => s.replace("      seg(pend, raw.replace(/^\\s+/, '')); pend = ''; expect = 'note';\r\n      continue;\r\n    }\r\n    if (!t) { flush(); expect = 'lyric'; continue; }", "      if (_lhcSegChord(t)) { pend = t; continue; }\r\n      seg(pend, raw.replace(/^\\s+/, '')); pend = ''; expect = 'note';\r\n      continue;\r\n    }\r\n    if (!t) { flush(); expect = 'lyric'; continue; }")],
  ["paste-chord-chart-harness.js", "a word split across chords is padded apart",
    s => s.replace("      if (at > wd.length && (!wd || /[\\s-]$/.test(wd))) wd +=", "      if (at > wd.length) wd +=")],
  ["paste-chord-chart-harness.js", "a chord is put at the line's start, not over its chunk",
    s => s.replace("      var at = Math.max(wd.length, ch.length ? ch.length + 1 : 0);", "      var at = ch.length ? ch.length + 1 : 0;")],
  ["paste-chord-chart-harness.js", "any short chord sheet is taken for a chart in segments",
    s => s.replace("  if (lone < 6 || lone < 0.6 * chordLines || !frag || fragLen / frag > 24) return null;", "  if (!lone) return null;")],
  ["paste-chord-chart-harness.js", "the editor's tidy does not rebuild the chart",
    s => s.replace("  var _seg = typeof lhcChartFromSegments === 'function' ? lhcChartFromSegments(raw) : null;\r\n  if (_seg != null) raw = _seg;\r\n", "  var _seg = null;\r\n")],
  ["paste-chord-chart-harness.js", "the editor's paste ignores the copied HTML",
    s => s.replace("    _lyrPasteInsert(_h || text, _lyrSelOffsets(richEditor));", "    _lyrPasteInsert(text, _lyrSelOffsets(richEditor));")],
  ["songbooks-box-closes-harness.js", "a service chosen from the box leaves it open",
    s => s.replace("  function openSongbookFromOrder(orderId) {\r\n    if (window.sfSongbooksChosen) window.sfSongbooksChosen();\r\n", "  function openSongbookFromOrder(orderId) {\r\n")],
  ["songbooks-box-closes-harness.js", "a My Songbooks row chosen leaves it open",
    s => s.replace("  function openStandaloneSongbook(sbId) {\r\n    if (window.sfSongbooksChosen) window.sfSongbooksChosen();\r\n", "  function openStandaloneSongbook(sbId) {\r\n")],
  ["songbooks-box-closes-harness.js", "chosen does not close the box",
    s => s.replace("    if (m && m.classList.contains('show')) sfCloseSongbooks();", "    if (m && m.classList.contains('show')) {}")],
  ["songbooks-box-closes-harness.js", "the songbook shown does not close the box",
    s => s.replace("    // The Songbooks box closes over a songbook opened (gotcha 180).\r\n    try { if (window.sfSongbooksChosen) window.sfSongbooksChosen(); if (window.sfRecentBooksRedraw) window.sfRecentBooksRedraw(); } catch (e) {}\r\n    var orderTitle = currentOrderData ? (currentOrderData.orderName || currentOrderData.title || '') : '';\r\n    var nameEl = $('sbOrderNameDisplay');\r\n    if (nameEl) nameEl.textContent = orderTitle || 'Worship Order';", "    var orderTitle = currentOrderData ? (currentOrderData.orderName || currentOrderData.title || '') : '';\r\n    var nameEl = $('sbOrderNameDisplay');\r\n    if (nameEl) nameEl.textContent = orderTitle || 'Worship Order';")],
  ["songbooks-box-closes-harness.js", "what opens from the box is not lifted above it",
    s => s.replace("  body.sf-sb-open .add-songs-modal-overlay { z-index: 10008 !important; }", "  body.sf-sb-open .add-songs-modal-overlay { z-index: 9008 !important; }")],
  ["songbooks-box-closes-harness.js", "the page never says the box is open",
    s => s.replace("    if (document.body) document.body.classList.add('sf-sb-open');", "    if (false) document.body.classList.add('sf-sb-open');")],
  ["songbooks-box-closes-harness.js", "Escape under Add Songs closes the box behind it",
    s => s.replace("    if (document.getElementById('addSongsModalOverlay')) return;\r\n", "")],
  ["never-save-empty-harness.js", "a template that could not be read is written whole again",
    s => s.replace("    var plain = function() { delete row.template; return { template: null, taken: [], skipped: true }; };", "    var plain = function() { return { template: SBQ._tplPlain(local), taken: [] }; };")],
  ["never-save-empty-harness.js", "an update writes Untitled Order over the order's name",
    s => s.replace("      if (!payload.title) delete orderRow.title;\r\n", "")],
  ["never-save-empty-harness.js", "an update blanks created_by again",
    s => s.replace("      if (!payload.createdBy) delete orderRow.created_by;\r\n", "")],
  ["never-save-empty-harness.js", "a count that could not be read counts as none",
    s => s.replace("              if (!cr || cr.error || typeof cr.count !== 'number') {", "              if (false) {")],
  ["never-save-empty-harness.js", "Add to order saves the list entry's empty template",
    s => s.replace("        template: stored.template,\r\n        mediaLinks:", "        template: order.template || {},\r\n        mediaLinks:")],
  ["never-save-empty-harness.js", "the folders are deleted whole again",
    s => s.replace("      var gone = snap ? Object.keys(snap).filter(function(id) { return !have[id]; }) : [];", "      var gone = (snap ? Object.keys(snap) : ['a', 'b', 'x']).filter(function(id) { return !have[id]; });")],
  ["never-save-empty-harness.js", "every folder is written, changed or not",
    s => s.replace("      var changed = rows.filter(function(r) { return !snap || snap[r.id] !== JSON.stringify(r); });", "      var changed = rows;")],
  ["never-save-empty-harness.js", "every liturgy item is written on any change",
    s => s.replace("    return (items || []).filter(function(it) { return !_litItemSnap || _litItemSnap[it.id] !== _litItemJson(it); });", "    return (items || []);")],
  ["never-save-empty-harness.js", "deleting a duplicated item takes the other copy's file",
    s => s.replace("      if (!_shared && item.storagePath && (item.storageProvider", "      if (item.storagePath && (item.storageProvider")],
  ["never-save-empty-harness.js", "an empty value from a device that never read replaces a stored one",
    s => s.replace("    if (!hasBase && empty(L) && !empty(S)) return S;\r\n", "")],
  ["never-save-empty-harness.js", "a note taken out here comes back",
    s => s.replace("        if (hasBase && b && !l) { if (st && J(st) !== J(b)) res.push(st); return; }", "        if (hasBase && b && !l) { res.push(st); return; }")],
  ["never-save-empty-harness.js", "the occasion's save writes without reading",
    s => s.replace("      var merged = stored ? _occMerge(data, stored, base, base !== undefined) : data;", "      var merged = data;")],
  ["never-save-empty-harness.js", "a failed read of the choir parts counts as none for a write",
    s => s.replace("          if (r.error) { if (strict) throw new Error(r.error.message); return out; }", "          if (r.error) { return out; }")],
  ["never-save-empty-harness.js", "the choir replace deletes before it inserts",
    s => s.replace("        if (!r || r.error) throw new Error('the choir parts could not be read, so nothing was changed' + (r && r.error ? ' (' + r.error.message + ')' : ''));", "        if (r && !r.error) oldRows = r.data || [];")],
  ["never-save-empty-harness.js", "a failed display_style read writes the cache back",
    s => s.replace("      if (!r || r.error || !r.data) throw new Error('the song\\'s settings could not be read, so nothing was saved');", "      if (!r || r.error || !r.data) return lib;")],
  ["never-save-empty-harness.js", "the projection's settings are pushed before they were read",
    s => s.replace("    if (_sbProjHydratedFor !== ownerId) return;   // gotcha 181, as above", "    // (no guard)")],
  ["never-save-empty-harness.js", "a songbook from a failed read saves its songs",
    s => s.replace("      if (_sbStandaloneHeld()) { sbSetSaveStatus(null); return; }\r\n", "")],
  ["never-save-empty-harness.js", "Remove deletes a prayer it could not vouch for",
    s => s.replace("    var pray = pr && pr.text && !pr.unknown && norm(prayNow) === norm(pr.text) ? pr : null;", "    var pray = pr && pr.text && norm(prayNow) === norm(pr.text) ? pr : null;")],
  ["editor-paste-list-drag-harness.js", "a paste no longer replaces the selected words",
    s => s.replace("  var before = src.slice(0, a), after = src.slice(b);", "  var before = src.slice(0, a), after = src.slice(a);")],
  ["editor-paste-list-drag-harness.js", "a pasted block lands in the middle of the line",
    s => s.replace("  else before += '\\n';\r\n  if (before && _lyrTagOf", "  else before += '';\r\n  if (before && _lyrTagOf")],
  ["editor-paste-list-drag-harness.js", "a pasted heading gets no blank line above it",
    s => s.replace("  if (before && _lyrTagOf(p.text.split('\\n')[0]) && !/\\n\\n$/.test(before)) before += '\\n';", "")],
  ["editor-paste-list-drag-harness.js", "a <br> inside a line is read as nothing again",
    s => s.replace("if (tag === 'BR') { if (nl) { s += '\\n'; nl = false; } s += '\\n'; brEnd = true; }", "if (tag === 'BR') { brEnd = true; }")],
  ["editor-paste-list-drag-harness.js", "a line split off a heading keeps the heading's look",
    s => s.replace("  _lyrReclass(richEditor);\r\n", "")],
  ["editor-paste-list-drag-harness.js", "a no-break space from a web page stays in the words",
    s => s.replace(".replace(/[\\u00A0\\u2007\\u202F]/g, ' ');", ";")],
  ["editor-paste-list-drag-harness.js", "one word pasted (\"Bridge\") is taken for a heading",
    s => s.replace("  var block = t.indexOf('\\n') >= 0 || /^\\s*\\[[^\\]\\n]+\\]\\s*$/.test(t);", "  var block = t.indexOf('\\n') >= 0 || !!_lyrTagOf(t);")],
  ["editor-paste-list-drag-harness.js", "a song can be dragged into another section",
    s => s.replace("    d.ok = !!(a && b && _sbmSameSection(a, b));", "    d.ok = !!(a && b);")],
  ["editor-paste-list-drag-harness.js", "a redraw lands under a held song",
    s => s.replace("    if (_sbmLD && _sbmLD.on) { _sbmLD.renderAfter = true; return; }", "")],
  ["editor-paste-list-drag-harness.js", "the page scrolls under a lifted song",
    s => s.replace("{ if (_sbmLD && _sbmLD.on && e.cancelable) e.preventDefault(); }, { passive: false });", "{ if (_sbmLD && _sbmLD.on && e.cancelable) e.preventDefault(); }, { passive: true });")],
  ["editor-paste-list-drag-harness.js", "chords moved down by a paste lose their places",
    s => s.replace("    if (!(typeof isChordLineGlobal === 'function' && isChordLineGlobal(tail))) { after = after.replace(/^[ ]+/, ''); tail = tail.replace(/^[ ]+/, ''); }", "    { after = after.replace(/^[ ]+/, ''); tail = tail.replace(/^[ ]+/, ''); }")],
  ["editor-paste-list-drag-harness.js", "a heading typed is not drawn as one",
    s => s.replace("  if (tag) return 'editor-section-header ' + _lyrSectionType(tag.slice(1, -1));", "  if (tag) return 'editor-lyric-line';")],
  ["editor-paste-list-drag-harness.js", "an empty line's placeholder <br> is read as a line",
    s => s.replace("  if (brEnd && !(cut && s.length > 1)) s = s.slice(0, -1);", "")],
  ["editor-paste-list-drag-harness.js", "a finger scrolling the list starts a drag",
    s => s.replace("      if (!d.mouse && moved > 10) _sbmLDEnd(false);", "")],
  ["drawings-per-songbook-harness.js", "a drawing on Standard shows in every songbook again",
    s => s.replace("      return by === null || !m.book || m.book === by;", "      return true;")],
  ["drawings-per-songbook-harness.js", "drawings from before books were kept vanish",
    s => s.replace("      return by === null || !m.book || m.book === by;", "      return by === null || m.book === by;")],
  ["drawings-per-songbook-harness.js", "a named version's drawings are kept to one songbook",
    s => s.replace("    var by = (on && !v) ? (book === undefined ? (typeof _sbmBookNow === 'function' ? _sbmBookNow() : '') : book) : null;", "    var by = on ? (book === undefined ? (typeof _sbmBookNow === 'function' ? _sbmBookNow() : '') : book) : null;")],
  ["drawings-per-songbook-harness.js", "a new stroke does not say its songbook",
    s => s.replace("    if (_sbmBookOk === true) mark.book = _sbmBookNow() || null;\r\n", "")],
  ["drawings-per-songbook-harness.js", "Use on an earlier service brings every songbook's drawings",
    s => s.replace("    var theirs = (_sbmMarks[base] || []).filter(function(m) { return m && !m.version_id && m.book === from; });", "    var theirs = (_sbmMarks[base] || []).filter(function(m) { return m && !m.version_id; });")],
  ["drawings-per-songbook-harness.js", "Undo leaves the copied drawings behind",
    s => s.replace("        _sbArrDropMarks(song, ids);\r\n", "")],
  ["drawings-per-songbook-harness.js", "an earlier copy opened shows this songbook's drawings",
    s => s.replace("    if ((r.kind === 'earlier' || r.kind === 'member') && r.orderId) temp.__book = String(r.orderId);\r\n", "")],
  ["drawings-per-songbook-harness.js", "drawings are copied onto a copy singing a named version",
    s => s.replace("    if (!sup || _sbmBookOk !== true || !here || song.versionId || ((r.src || {}).versionId)) return Promise.resolve([]);", "    if (!sup || _sbmBookOk !== true || !here || ((r.src || {}).versionId)) return Promise.resolve([]);")],
  ["choir-parts-per-songbook-harness.js", "a songbook reads every songbook's choir parts again",
    s => s.replace("    return book ? q.eq('book', book) : q.is('book', null);", "    return q;")],
  ["choir-parts-per-songbook-harness.js", "a write deletes another songbook's lines",
    s => s.replace("    return SBQ_VOICE_LINES._scope(sb.from('song_voice_lines').select('id,part,sort_order,text,section').eq('song_id', songId), book)", "    return sb.from('song_voice_lines').select('id,part,sort_order,text,section').eq('song_id', songId)")],
  ["choir-parts-per-songbook-harness.js", "new lines are written without their songbook",
    s => s.replace("      if (scoped) row.book = book;\r\n", "")],
  ["choir-parts-per-songbook-harness.js", "Set up is offered this songbook's own parts as a start",
    s => s.replace("            if (book && k === book) return;\r\n", "")],
  ["choir-parts-per-songbook-harness.js", "a song with parts anywhere opens in Choir everywhere",
    s => s.replace("      return !!(here && here[_sbBaseSongId(song)]);", "      return true;")],
  ["choir-parts-per-songbook-harness.js", "another songbook's lines are kept when one is opened",
    s => s.replace("      _sbVoiceLines = {}; _sbVoiceWanted = {}; _sbVoiceRetryAt = {};\r\n", "")],
  ["choir-parts-per-songbook-harness.js", "parts taken out of one songbook clear the song's flag",
    s => s.replace("        var anyLeft = rows.length ? Promise.resolve(true) : (!scoped ? Promise.resolve(false) :", "        var anyLeft = rows.length ? Promise.resolve(true) : (true ? Promise.resolve(false) :")],
  ["choir-parts-per-songbook-harness.js", "the start chosen is ignored",
    s => s.replace("    var rows = (from && from.length) ? from.map(function(x) {", "    var rows = (false && from && from.length) ? from.map(function(x) {")],
  ["choir-parts-per-songbook-harness.js", "the library shows its Choir tab again",
    s => s.replace("    _choirBtn2.style.display = 'none';   // the library has no Choir tab (gotcha 179)", "    _choirBtn2.style.display = (song.voiceLayout === 'two-part') ? '' : 'none';")],
  ["choir-parts-per-songbook-harness.js", "a line added is no songbook's",
    s => s.replace("      if (ok) ins.book = book || null;\r\n", "")],
  ['order-read-failure-harness.js', 'Restore refuses an order that is completely empty again',
    s => s.replace('        if (!_ologLast[o.id]) { _ologLast[o.id] = _ologNowData(); _ologSitSet(o.id, null); }', '')],
  ['order-read-failure-harness.js', 'an empty order\'s version is written over this device\'s sitting',
    s => s.replace('        if (!_ologLast[o.id]) { _ologLast[o.id] = _ologNowData(); _ologSitSet(o.id, null); }', '        if (!_ologLast[o.id]) { _ologLast[o.id] = _ologNowData(); }')],
  ['order-read-failure-harness.js', 'a failed read of the items is an order with no items again',
    s => s.replace('      if (ir.error || !Array.isArray(ir.data)) {', '      if (false) {')],
  ['order-read-failure-harness.js', 'an answer with no list is read as an empty order',
    s => s.replace('      if (ir.error || !Array.isArray(ir.data)) {', '      if (ir.error) {')],
  ['order-read-failure-harness.js', 'the sync takes every item off the screen at once',
    s => s.replace('  function _orderSyncAllGone(seenCount, liveCount) { return seenCount > 0 && liveCount === 0; }', '  function _orderSyncAllGone(seenCount, liveCount) { return false; }')],
  ['order-read-failure-harness.js', 'the sync never asks whether every item went at once',
    s => s.replace('      if (_orderSyncAllGone(Object.keys(seen).length, Object.keys(live).length)) { _orderSyncPending = null; return; }', '')],
  ['order-read-failure-harness.js', 'an empty screen nobody emptied is permission to delete',
    s => s.replace('      !!userCleared && Object.keys(userCleared).some(function(k) { return userCleared[k]; });', '      true;')],
  ['order-read-failure-harness.js', 'the save does not ask who emptied the order',
    s => s.replace('_domContentCount, _snapshotItemCount, _woUserClearedTypes);', '_domContentCount, _snapshotItemCount, { any: true });')],
  ['share-link-song-harness.js', 'titles differing only by a comma in a number stop matching',
    s => s.replace(DESPACED, '')],
  ['share-link-song-harness.js', 'Transcribe offers itself on links Add as Song refuses',
    s => s.replace(SCRIBE_GUARD, '')],
  ['share-link-song-harness.js', 'only English letters survive normalising a title',
    s => s.replace(ANY_SCRIPT, "          .replace(/[^a-z0-9]+/g, ' ')")],
  ['share-link-song-harness.js', 'two-letter typo tolerance reaches Mandarin again',
    s => s.replace(TYPO_LATIN, '        if (Math.max(x.length, y.length) <= 24) {')],
  ['share-link-song-harness.js', 'video decoration is left on the song title',
    s => s.replace(CLEAN_NOISE, '')],
  ['share-link-song-harness.js', 'a Facebook reel stops being recognised',
    s => s.replace(/[^\n]*type:'facebook-video',[^\n]*label:'Facebook Reel'[^\n]*\r?\n/, '')],

  // Two-part songs. Every one of these leaves a page that still looks
  // like a song -- which is the whole reason the harness exists.
  //
  // The first is the one that matters most: without the rest cell, the
  // lane that is singing slides into the lane that is not, and the page
  // calmly tells the women to sing the men's line.
  ['voice-lines-harness.js', 'a resting part stops occupying its lane',
    s => s.replace('_rest: function(cls, tag, part, g) {', "_rest: function(cls, tag, part, g) { return '';")],
  ['voice-lines-harness.js', 'rows pair by bar number instead of sortOrder',
    s => s.replace('var k = String(ln.sortOrder == null ? 0 : ln.sortOrder);',
                   'var k = String(ln.barStart);')],
  ['voice-lines-harness.js', 'a unison passage is filed as the women alone',
    s => s.replace("if (p === 'both') b.both = ln;",
                   "if (p === 'both') b.women = ln;")],
  // The gap notice was suppressed at a verse boundary once, which is
  // exactly where this carol's two-bar rest falls, so it vanished.
  ['voice-lines-harness.js', 'a rest straddling a verse boundary is swallowed again',
    s => s.replace('out.push(\'<div class="vl-section">\' + V._esc(section) + \'</div>\');',
                   'out.push(\'<div class="vl-section">\' + V._esc(section) + \'</div>\'); prev = null;')],
  // The song's own words are offered from the women's line, which is both
  // the melody and, in this carol, the line without the engraving typos.
  // One line, not two: Index.html is CRLF, so a pattern spanning a newline
  // matches nothing and goes stale instead of going red.
  // The pick moved into leadLine, which toPlainLyrics and the chord row
  // now share -- a chord has to sit over the lyric its moment contributed,
  // so if the two ever chose differently every chord after the first
  // disagreement would print above the wrong words.
  ['voice-lines-harness.js', "the song's suggested words come from the men instead",
    s => s.replace('if (g.women && !g.women.sustained) return g.women;',
                   'if (g.men && !g.men.sustained) return g.men;')],
  ['voice-lines-harness.js', 'a held vowel is offered as if it were a lyric',
    s => s.replace('if (g.women && !g.women.sustained) return g.women;', 'if (g.women) return g.women;')],
  // The chord row reads and writes the song's own lyrics column. Too
  // loose and a chord lands over words it is not played against; too
  // eager and the write puts a chord line where a lyric should be.
  ['voice-lines-harness.js', 'chords are matched by spelling, so hyphenation misses',
    s => s.replace("var n = function(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ''); };",
                   "var n = function(s) { return String(s == null ? '' : s); };")],
  ['voice-lines-harness.js', 'a repeated line always takes the first chord line',
    s => s.replace('if (cursor) { cursor.at = i + 1; cursor.last = index[i]; cursor.lastPart = part; cursor.rest = null; }', '')],
  // The two sides of one judgement: different parts on the same words are
  // one line and share a chord; the SAME part on the same words is a
  // refrain repeated and takes the next. Breaking it either way is
  // wrong, so break it both ways.
  ['voice-lines-harness.js', 'each part eats its own chord line, starving the verses',
    s => s.replace('if (cursor && cursor.last && cursor.lastPart && part !== cursor.lastPart &&',
                   'if (false &&')],
  ['voice-lines-harness.js', 'a repeated refrain is given the chords of the one before',
    s => s.replace('cursor.lastPart && part !== cursor.lastPart &&', '')],
  ['voice-lines-harness.js', 'clearing a chord leaves a blank line above the words',
    s => s.replace("if (!text.trim()) lines.splice(chordAt, 1);          // drop the row",
                   "if (!text.trim()) lines[chordAt] = '';")],
  ['voice-lines-harness.js', 'a new chord row overwrites the lyric instead of going above it',
    s => s.replace('lines.splice(lyricAt, 0, text);                      // a new row above',
                   'lines[lyricAt] = text;')],
  // The alignment contract, and the exact way it was broken: the chord row
  // and the lyric under it must be one size, because a chord is placed by
  // character offset. Shipped at 13.12px over 17.86px and nobody could see
  // it from a screenshot.
  ['voice-lines-harness.js', 'the chord row is sized on its own again',
    s => s.replace('font-size: var(--vl-text); font-weight: 800; color: #14532d; letter-spacing: 0; }',
                   'font-size: 0.82em; font-weight: 800; color: #14532d; letter-spacing: 0; }')],
  ['voice-lines-harness.js', 'the monospace rule shrinks the lyric again',
    s => s.replace("'Courier New',monospace; }\r\n  .vl-chords--empty",
                   "'Courier New',monospace; font-size: 0.94em; }\r\n  .vl-chords--empty")],
  // The exact bump is a taste decision and has already moved once. What
  // must not move is that the size is DERIVED from the lyric size rather
  // than written as a literal, because a literal is how the chord row and
  // the words drift apart again.
  ['voice-lines-harness.js', 'the chord size is hard-coded instead of derived',
    s => s.replace('--vl-text: calc(var(--sf-lyric-size, 19px) - 1px);',
                   '--vl-text: 18px;')],
  ['voice-lines-harness.js', 'the row rhythm stops being tokenised',
    s => s.replace('.vl-sys { padding: var(--vl-row) 0;', '.vl-sys { padding: 9px 0;')],
  ['voice-lines-harness.js', 'a section header is taken for a lyric a chord can sit over',
    s => s.replace("      if (/^\\s*\\[.+\\]\\s*$/.test(line)) continue;          // a section header\r\n", "")],
  ['voice-lines-harness.js', 'the bar-later echo is offered as a second line',
    s => s.replace("if (!t || t === last) return;", "if (!t) return;")],
  ['voice-lines-harness.js', 'lyrics stop being escaped on the way into the page',
    s => s.replace('_esc: function(s) {',
                   "_esc: function(s) { return String(s == null ? '' : s);")],

  // Starting an arrangement from a song that has none. The seed is the only
  // thing standing between a liturgist and retyping a whole carol.
  ['voice-lines-harness.js', 'a new arrangement seeds the women alone, not unison',
    s => s.replace("out.push({ part: 'both', text: line,", "out.push({ part: 'women', text: line,")],
  ['voice-lines-harness.js', 'chord lines are seeded as words somebody must sing',
    s => s.replace('      if (chord(raw)) return;', '      if (false) return;')],
  // One line, not two: Index.html is CRLF, so a pattern spanning a newline
  // goes stale instead of going red. The parseVoiceText line is nearly the
  // same but carries `cur = null`, so this anchor stays unique.
  ['voice-lines-harness.js', 'section headers are seeded as lyrics',
    s => s.replace('if (sec) { section = sec[1].trim(); return; }',
                   'if (sec) { section = sec[1].trim(); }')],
  ['voice-lines-harness.js', 'every seeded line lands in one group',
    s => s.replace('section: section, sortOrder: order++, sustained: false });',
                   'section: section, sortOrder: 0, sustained: false });')],

  // The stacked layout. A part joining mid-phrase has to sit under the words
  // it shares; back at the left margin the page says the men start the
  // phrase when they actually start four words into it.
  // These four guarded leadIn, the automatic indent. It is gone -- it was
  // what made the left edge ragged -- and what replaced it is the lane
  // model, so that is what is broken here instead.
  //
  // women is tested BEFORE men in partFamily, and this mutation is the
  // whole reason to say so: the word "women" CONTAINS "men", so the other
  // order paints every Women 2 lane in the men's colour. It is the kind of
  // wrong that looks like a theme decision rather than a bug.
  ['voice-lines-harness.js', 'men is tested before women, so Women 2 turns teal',
    s => s.replace("if (k.indexOf('women') > -1) return 'women';\r\n    if (k.indexOf('men') > -1) return 'men';",
                   "if (k.indexOf('men') > -1) return 'men';\r\n    if (k.indexOf('women') > -1) return 'women';")],
  // A song that names its own parts must not also sprout the bare lanes.
  ['voice-lines-harness.js', 'the canonical pair is forced on every song',
    s => s.replace('if (seen.women || seen.men) {', 'if (true) {')],
  ['voice-lines-harness.js', 'a two-part song loses the lane that is resting',
    s => s.replace('if (seen.women || seen.men) {', 'if (false) {')],
  // Lanes stack women above men. Sorted by first appearance alone, a verse
  // the men open puts them on top for the whole song.
  ['voice-lines-harness.js', 'the stack follows first appearance, not the staves',
    s => s.replace('return (a.r - b.r) || (a.i - b.i);', 'return (a.i - b.i);')],
  // A bracket WITH words after it names a part; a bracket alone is a
  // section. Drop the parse and "[Women 1] ..." becomes a unison line
  // whose words begin with somebody's part name.
  // A chorus written in named parts lost every chord because leadLine
  // knew only the three canonical names. Break the fallback either way:
  // remove it and the chords vanish again; drop its guard and held
  // vowels start counting as lyrics.
  ['voice-lines-harness.js', 'a moment of named parts has no lead line again',
    s => s.replace('      if (ln && !ln.sustained && String(ln.text || \'\').trim()) return ln;',
                   '      if (false) return ln;')],
  ['voice-lines-harness.js', 'the fallback stops skipping held vowels',
    s => s.replace('      if (ln && !ln.sustained && String(ln.text || \'\').trim()) return ln;',
                   '      if (ln) return ln;')],
  // The lane stack follows insertion order. Ordered by part instead, the
  // alphabet decides it and a chorus prints its tune below its harmonies.
  ['voice-lines-harness.js', 'the rows are read back in alphabetical part order',
    s => s.replace(".order('id', { ascending: true })\r\n        .range(from, from + 999)",
                   ".order('part', { ascending: true })\r\n        .range(from, from + 999)")],
  // One transposition convention. With two, the songbook's lyrics page
  // and the choir page beside it spelled the same key differently --
  // "Eb Ab" against "D# G#", both on screen at once.
  ['voice-lines-harness.js', 'going down spells with sharps again',
    s => s.replace('var OUT   = steps < 0 ? FLATS : NOTES;', 'var OUT   = NOTES;')],
  ['voice-lines-harness.js', 'going up spells with flats',
    s => s.replace('var OUT   = steps < 0 ? FLATS : NOTES;', 'var OUT   = steps < 0 ? NOTES : FLATS;')],
  // Transposing in place drags every chord after one that changed
  // length, which on a page placed by character offset means every
  // chord after the first Bb lands on the wrong syllable.
  ['voice-lines-harness.js', 'transposing rewrites in place and shifts the columns',
    s => s.replace("? V._transposeAligned(raw, steps, o.transposeFn) : raw;",
                   "? o.transposeFn(raw, steps) : raw;")],
  ['voice-lines-harness.js', 'a transposed chord stops returning to its column',
    s => s.replace("if (out.length < col) out += new Array(col - out.length + 1).join(' ');",
                   "if (out.length) out += ' ';")],
  // The musicians read the choir page, so it has to move with the key.
  ['voice-lines-harness.js', 'the choir page ignores the transpose buttons again',
    s => s.replace("return (steps && raw && typeof o.transposeFn === 'function')",
                   "return (false && raw && typeof o.transposeFn === 'function')")],
  // Transposing the display must never move what is stored, and editing
  // while transposed would write a chord back through a transposer that
  // respells every flat as a sharp.
  ['voice-lines-harness.js', 'a transposed row can be edited, respelling the song',
    s => s.replace('if (steps) editable = false;', '')],
  ['voice-lines-harness.js', 'the row forgets the chord it actually stores',
    s => s.replace('if (hit) attrs += \' data-chord-raw="\' + V._esc(raw) + \'"\';', '')],
  // Reordering a songbook by drag used to rename it and wipe its saved
  // per-song state, because save() writes the whole row. Third table to
  // be bitten by that, after songs and order_items.
  ['voice-lines-harness.js', 'the reorder goes back to the full-row write',
    s => s.replace('SBQ_SONGBOOKS.updateFields(_sbStandaloneId, {',
                   'SBQ_SONGBOOKS.save({ id: _sbStandaloneId, songIds: [] }); SBQ_SONGBOOKS.save({')],
  ['voice-lines-harness.js', 'the narrow write invents a name it was not given',
    s => s.replace('if (patch && patch.name != null) row.name = patch.name;',
                   "row.name = (patch && patch.name) || 'Untitled Songbook';")],
  // The printed songbook opens a standalone document. Drop the score's
  // rules from it and every chord slides to the left margin while the
  // part chips stack above their words -- on the page the carolers hold.
  ['voice-lines-harness.js', 'the print document loses the score stylesheet',
    s => s.replace("'<style>' + _sbChoirScoreCss() +", "'<style>' +")],
  ['voice-lines-harness.js', 'the lifted stylesheet stops being deduplicated',
    s => s.replace("if (txt.indexOf('.vl-') > -1 && !seen[txt]) { seen[txt] = 1; out.push(txt); }",
                   "if (txt.indexOf('.vl-') > -1) { out.push(txt); }")],
  // A moment whose words are not in the song has nowhere to put a chord.
  ['voice-lines-harness.js', 'an unmatched moment invites a chord it cannot take',
    s => s.replace('chordRow = V._chordRow(hit, over, !!o.chordEdit && !!hit, !!o.chordEdit, o);',
                   'chordRow = V._chordRow(hit, over, !!o.chordEdit, !!o.chordEdit, o);')],
  // Both found in real use, on a song somebody was actually writing.
  ['voice-lines-harness.js', 'the colon after a part name goes into the lyric again',
    s => s.replace('var br = /^\\[([^\\]]+)\\]\\s*:?\\s*/.exec(s);',
                   'var br = /^\\[([^\\]]+)\\]\\s*/.exec(s);')],
  ['voice-lines-harness.js', 'a part named in one section is drawn over the whole song',
    s => s.replace("var laneList = lanesBySection[g.section || ''] || [];",
                   'var laneList = V.lanes(lines);')],
  ['voice-lines-harness.js', 'a named part is read as lyrics instead',
    s => s.replace('var br = /^\\[([^\\]]+)\\]\\s*:?\\s*/.exec(s);', 'var br = null;')],

  // The editor, and the cue the carolers asked for. The first of these is
  // the placement rule itself: a line with no bars sings AT THE SAME MOMENT
  // as the line above it, and without that the two parts stop being
  // simultaneous and the whole arrangement becomes a list.
  ['voice-lines-harness.js', 'a line with no bars stops joining the one above',
    s => s.replace('if (hasBars || taken) {', 'if (true) {')],
  ['voice-lines-harness.js', 'a section header stops closing the group above it',
    s => s.replace("if (sec) { section = sec[1].trim(); cur = null; return; }",
                   "if (sec) { section = sec[1].trim(); return; }")],
  ['voice-lines-harness.js', 'held notes do not survive a trip through the editor',
    s => s.replace("r[0] + (r[1].sustained ? '~' : '') + (r[1].text || '')",
                   "r[0] + (r[1].text || '')")],
  // The two cue mutations that lived here went with the cue itself: the
  // banners were struck off the design, so there is no annotate() left to
  // break. What replaced them guards the label and the blank.
  ['voice-lines-harness.js', 'a unison line is labelled BOTH again',
    s => s.replace("V._line('both', 'All', g.both, o, inl)", "V._line('both', 'Both', g.both, o, inl)")],
  // Bars left the editor with the gutter, and the blank line took over the
  // job their absence used to do. It is now the whole of the grouping
  // syntax, so both ends of it are worth breaking.
  ['voice-lines-harness.js', 'groups stop being separated in the editor source',
    s => s.replace("return blocks.map(function(b) { return b.join('\\n'); }).join('\\n\\n');",
                   "return blocks.map(function(b) { return b.join('\\n'); }).join('\\n');")],
  ['voice-lines-harness.js', 'a blank line stops closing the group',
    s => s.replace('if (!line.trim()) { cur = null; return; }', 'if (!line.trim()) { return; }')],
  ['voice-lines-harness.js', 'a silent part goes back to a mark instead of a blank',
    // The class name appears twice -- the CSS rule first, then the markup.
    // String.replace takes only the first, so renaming "vl-blank" alone
    // restyles a stylesheet and leaves the element untouched: a mutation
    // that changes the file and nothing else. Anchor on the markup.
    s => s.replace('class="vl-blank" aria-hidden', 'class="vl-nothing" aria-hidden')],
  // rematch decides whether a practice take survives a save, and it can
  // fail in two opposite directions. Too strict and a save that changed
  // nothing empties the song of its recordings -- the bug this was written
  // for. Too loose and a take plays against words it is not a recording
  // of, which is quieter and worse. One mutation each way.
  ['voice-lines-harness.js', 'the words stop counting, so any line matches any line',
    s => s.replace("var strict = function(r) { return r.part + '|' + so(r) + '|' + norm(r.text); };",
                   "var strict = function(r) { return r.part + '|' + so(r); };")],
  ['voice-lines-harness.js', 'a line that moved loses its take again',
    s => s.replace("if (oldLoose[k].length !== 1) return;", "return;")],
  ['voice-lines-harness.js', 'repeated words are guessed at instead of left alone',
    s => s.replace("if (!cand || cand.length !== 1) return;", "if (!cand) return;")],
  // Two sections renamed in one save cannot be told apart; guessing moves
  // a verse's takes onto the chorus.
  ['voice-lines-harness.js', 'two sections renamed at once are guessed at',
    s => s.replace("    if (gone.length !== 1 || fresh.length !== 1) return null;",
                   "    if (gone.length < 1 || fresh.length < 1) return null;")],
  ['voice-lines-harness.js', 'a section deleted and another written is taken for a rename',
    s => s.replace("      if (kept * 2 < was.length) return null;",
                   "")],
  // A drawn remark lands on the words it was drawn round because its
  // anchor is the box its first point is in, or the nearest one above or
  // below; and the eraser asks the distance to a SEGMENT, clamped to it.
  ['songbook-marks-harness.js', 'a stroke in the gap is anchored sideways rather than to the nearer line',
    s => s.replace("      var d = dy * 4 + dx;", "      var d = dx;")],
  ['songbook-marks-harness.js', 'the eraser reaches past the end of a stroke',
    s => s.replace("      var t = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L)) : 0;",
                   "      var t = L ? ((x - ax) * vx + (y - ay) * vy) / L : 0;")],
  // On paper the box is stretched to the block; a pen that stretched with it
  // would be twice as thick across and hairline down, and a mark on the words
  // under a chord line would be drawn over the chords.
  ['songbook-marks-harness.js', 'the printed pen stretches with the box',
    s => s.replace(' vector-effect="non-scaling-stroke"', '')],
  ['songbook-marks-harness.js', 'a mark on the second line of a block is printed on the first',
    s => s.replace("return r4(f[0]) + ',' + r4((f[1] + line) / span);", "return r4(f[0]) + ',' + r4(f[1] / span);")],
  // A stroke kept in ems must scale both axes by the same font size, from
  // the word's centre; stretching one axis by the box is what scribbled
  // the handwriting on the phone.
  ['songbook-marks-harness.js', 'a stroke is kept from the word\'s corner, not its centre',
    s => s.replace("  function _sbmMarkOrigin(box) { return box.kind === 'token' ? [box.x + box.w / 2, box.y + box.h / 2] : [box.x, box.y]; }",
                   "  function _sbmMarkOrigin(box) { return [box.x, box.y]; }")],
  // Handwriting that runs off a phone's card must come back in, together
  // with the arrow beside it, and about the word -- not off into nothing.
  ['songbook-marks-harness.js', 'a stroke off the card is left to be cut off',
    s => s.replace("        if (q[0] > right && q[0] > ox && ox < right) k = Math.min(k, (right - ox) / (q[0] - ox));", "")],
  ['songbook-marks-harness.js', 'a shrunk stroke drifts from its word',
    s => s.replace("    return pts.map(function(q) { return [origin[0] + (q[0] - origin[0]) * k, origin[1] + (q[1] - origin[1]) * k]; });",
                   "    return pts.map(function(q) { return [q[0] * k, q[1] * k]; });")],
  ['songbook-marks-harness.js', 'a stroke no longer follows the width of its word',
    s => s.replace("    return tool === 'em' ? [w, em] : [w, w];", "    return tool === 'em' ? [w, em] : [em, em];")],
  // A drawing is scaled as a whole, or a ring comes out an egg; an arrow
  // between two words is turned to the line between them, or it points at
  // nothing; and its strokes are told apart by their shape.
  ['songbook-marks-harness.js', 'a ring is drawn as an egg again',
    s => s.replace("    return tool === 'em' ? [w, em] : [w, w];", "    return [w, em];")],
  ['songbook-marks-harness.js', 'an arrow between two words forgets the turn between them',
    s => s.replace("    if (box.kind === 'link') return [box.P[0] + (f[0] * box.cos - f[1] * box.sin) * box.L, box.P[1] + (f[0] * box.sin + f[1] * box.cos) * box.L];",
                   "    if (box.kind === 'link') return [box.P[0] + f[0] * box.L, box.P[1] + f[1] * box.L];")],
  ['songbook-marks-harness.js', 'an underline is taken for a ring',
    s => s.replace("    return Math.hypot(a[0] - z[0], a[1] - z[1]) <= 0.35 * Math.hypot(b[2] - b[0], b[3] - b[1]) + 4;", "    return true;")],
  ['songbook-marks-harness.js', 'an arrowhead no longer lies along its shaft',
    s => s.replace("      if (Math.hypot(P[0] + t * vx - q[0], P[1] + t * vy - q[1]) > tol) return false;", "      if (Math.hypot(P[0] + t * vx - q[0], P[1] + t * vy - q[1]) > 0) return false;")],
  ['songbook-marks-harness.js', 'a stroke drawn beside the last one starts a drawing of its own',
    s => s.replace("  function _sbmBoxesNear(a, b, pad) { return !(b[0] > a[2] + pad || b[2] < a[0] - pad || b[1] > a[3] + pad || b[3] < a[1] - pad); }",
                   "  function _sbmBoxesNear(a, b, pad) { return !(b[0] > a[2] || b[2] < a[0] || b[1] > a[3] || b[3] < a[1]); }")],
  // The phone view is a second copy of the app on production data: every
  // way it could write must stay shut, or opening a panel to LOOK at a
  // song could save over it, announce a phantom user, or post as one.
  ['songbook-phone-harness.js', 'the phone view can delete rows',
    s => s.replace("        ['insert', 'upsert', 'update', 'delete'].forEach(function(m) { if (b && b[m]) b[m] = _lhcDenied; });",
                   "        ['insert', 'upsert', 'update'].forEach(function(m) { if (b && b[m]) b[m] = _lhcDenied; });")],
  ['songbook-phone-harness.js', 'the phone view can call a database function',
    s => s.replace("      if (c.rpc) c.rpc = _lhcDenied;", "")],
  ['songbook-phone-harness.js', 'the phone view uploads through a fresh storage client',
    s => s.replace("      if (desc && desc.get) Object.defineProperty(c, 'storage', { configurable: true, get: function() { return fixStorage(desc.get.call(c)); } });",
                   "      if (desc && desc.get) fixStorage(desc.get.call(c));")],
  ['songbook-phone-harness.js', 'the phone view broadcasts to the songbook\'s channel',
    s => s.replace("          ch.send = function() { return Promise.resolve('ok'); };", "")],
  ['songbook-phone-harness.js', 'the phone view lets a PATCH onto the network',
    s => s.replace("        if (m === 'GET' || m === 'HEAD' || /\\/storage\\/v1\\/object\\/(list|sign)\\//.test(u)) return f.apply(this, arguments);",
                   "        if (m !== 'POST') return f.apply(this, arguments);")],
  ['songbook-phone-harness.js', 'the phone view saves its settings over the desk\'s',
    s => s.replace("      P.setItem = function(k, v) { bag(this)[String(k)] = String(v); };", "")],
  // What a stroke is attached to has to be shown long enough to see, and
  // named right; and the phone view must find the desk's song in a book
  // built from an order, whose item ids differ from load to load.
  // The phone re-measured every row and repainted the canvas ~11 times a
  // second because this took a class off and put it back on every pass.
  // A section's name is the song writer's: a '/' or '>' in it must not cut
  // the key apart and lose every mark on that section.
  ['songbook-marks-harness.js', 'a slash in a section\'s name cuts its marks\' keys apart',
    s => s.replace("      var b = /^(s:[\\s\\S]*?\\|\\d+|l:\\d+)(?:\\/([\\s\\S]*))?$/.exec(x);",
                   "      var b = /^([^\\/]*)(?:\\/([\\s\\S]*))?$/.exec(x);")],
  ['songbook-marks-harness.js', 'a > in a section\'s name is taken for a link',
    s => s.replace("    var ends = k.split(/>(?=[sl]:)/).map(function(x) {", "    var ends = k.split('>').map(function(x) {")],
  // Undo on one song deleted the last stroke of another, in the database,
  // with nothing on the screen to show for it.
  ['songbook-marks-harness.js', 'undo deletes the last stroke of any song',
    s => s.replace("    for (i = D.undo.length - 1; i >= 0; i--) if (shown.indexOf(D.undo[i].base) !== -1) break;",
                   "    i = D.undo.length - 1;")],
  ['songbook-marks-harness.js', 'undo skips a stroke that is still saving',
    s => s.replace("    if (String(u.local.id).indexOf('tmp_') === 0) {", "    if (false) {")],
  // A chord line too long for a phone's row: set smaller with its words,
  // or the words wrap where the chords do not and the chords float.
  ['songbook-marks-harness.js', 'a chord line too long for the row is left to wrap apart from its words',
    s => s.replace("    var k = Math.min(1, (avail - 2) / (chars * charPx));", "    var k = 1;")],
  ['songbook-marks-harness.js', 'keeping rows alike churns the class and the canvas loops on it',
    s => s.replace("      if (stack !== had) sys.classList.toggle('vl-sys--stack', stack);",
                   "      if (had) sys.classList.remove('vl-sys--stack');\r\n      if (stack) sys.classList.add('vl-sys--stack');")],
  ['songbook-marks-harness.js', 'an arrow ending just under a chord is pinned to a word of that row',
    s => s.replace("    var pool = (at.rowHit && !anyRow) ? at.tokens.filter(function(t) { return t.row === at.rowHit; }) : at.tokens;",
                   "    var pool = at.rowHit ? at.tokens.filter(function(t) { return t.row === at.rowHit; }) : at.tokens;")],
  ['songbook-marks-harness.js', 'the glow is gone before it is seen',
    s => s.replace("    var hold = 1100, fade = 800;", "    var hold = 0, fade = 1;")],
  ['songbook-marks-harness.js', 'an arrow is captioned by its tail alone',
    s => s.replace("    if (ends.length > 1) return 'From ' + one(ends[0]) + ' to ' + one(ends[1]);", "")],
  ['songbook-marks-harness.js', 'the phone view loses the song in a book built from an order',
    s => s.replace("    return same[nth || 0] || same[0] || null;", "    return null;")],
  ['songbook-marks-harness.js', 'a printed stroke between two words loses its ends',
    s => s.replace(`class="sb-mark-svg sb-mark-link" data-a="' + a + '" data-b="' + b + '">`, `class="sb-mark-svg sb-mark-link">`)],
  ['voice-lines-harness.js', 'a chorus sung twice is one anchor',
    s => s.replace("        sectionKey = runs[section] > 1 ? section + '#' + runs[section] : section;",
                   "        sectionKey = section;")],
  ['songbook-marks-harness.js', 'a box with no height takes a stroke',
    s => s.replace("      var b = boxes[i]; if (!b || !(b.h > 0)) continue;", "      var b = boxes[i]; if (!b) continue;")],
  // A rewritten line must raise the banner; a part that could not be read
  // must not, or every hiccup of the network would nag.
  // The songbook poll read the whole order every 2 seconds on every open
  // device; it asks for the last-edited time first, and must not skip a
  // change, or one device's edit never reaches the others.
  ['songbook-live-harness.js', 'the poll reads the whole order every time again',
    s => s.replace("    if (!_sbPollFullRead[oid]) { _sbPollFullRead[oid] = true; return Promise.resolve(true); }",
                   "    return Promise.resolve(true);")],
  ['songbook-live-harness.js', 'the poll skips an order that has changed',
    s => s.replace("      return v !== 'same';", "      return false;")],
  ['songbook-live-harness.js', 'rewritten lines no longer ask for a refresh',
    s => s.replace("structural: differs('lines') || differs('songs') || differs('book') };", "structural: differs('songs') || differs('book') };")],
  ['songbook-live-harness.js', 'a part that could not be read counts as a change',
    s => s.replace("    var differs = function(k) { return seen[k] !== cur[k] && cur[k] !== 'na' && seen[k] !== 'na'; };",
                   "    var differs = function(k) { return seen[k] !== cur[k]; };")],
  ['songbook-overview-harness.js', 'every extra part gets the same brown again',
    s => s.replace("      out[k] = _SB_PART_PALETTE[i % _SB_PART_PALETTE.length]; i++;",
                   "      out[k] = _SB_PART_PALETTE[0]; i++;")],
  ['voice-lines-harness.js', 'the margin counts on its own, not from lineNumbers',
    s => s.replace("      var at = numbered[gi] || { n: gi + 1, overall: gi + 1, sectionKey: section || '' };",
                   "      var at = { n: gi + 1, overall: gi + 1, sectionKey: section || '' };")],
  // A line's number is its place in its section; forgetting to restart
  // the count at a header numbers the second verse from where the first
  // left off.
  ['voice-lines-harness.js', 'line numbers run on across sections',
    s => s.replace("        section = g.section; n = 0;",
                   "        section = g.section;")],
  ['recordings-harness.js', 'the stamp loses its year',
    s => s.replace("return p(d.getHours()) + ':' + p(d.getMinutes()) + ', ' + d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear();",
                   "return p(d.getHours()) + ':' + p(d.getMinutes()) + ', ' + d.getDate() + ' ' + M[d.getMonth()];")],
  ['voice-lines-harness.js', 'a part change no longer detaches the take',
    s => s.replace("var loose = function(r) { return r.part + '|' + norm(r.text); };",
                   "var loose = function(r) { return norm(r.text); };")],

  // Two recorders write to one table. The songbook panel lists both and
  // must count only its own, or ten takes made in the choir view stop it
  // recording at all -- and it finds out after the singing, so the take is
  // thrown away with the refusal.
  ['recordings-harness.js', 'the limit counts takes the panel did not make',
    s => s.replace("return listEl ? listEl.querySelectorAll('.sb-rec-item:not([data-line-take])').length : 0;",
                   "return listEl ? listEl.querySelectorAll('.sb-rec-item').length : 0;")],
  ['recordings-harness.js', 'a line take is no longer marked as one',
    s => s.replace("var lineMark = (r.line_id != null || r.section) ? ' data-line-take=\"1\"' : '';",
                   "var lineMark = '';")],
  // A section take has no line_id either. Counted as the panel's, ten of
  // them would stop it recording; unmarked, the cap would count them.
  ['recordings-harness.js', 'a section take counts against the panel limit',
    s => s.replace("return r.line_id == null && !r.section; }).length;",
                   "return r.line_id == null; }).length;")],
  ['recordings-harness.js', 'a section take is no longer marked as the choir view',
    s => s.replace("(r.line_id != null || r.section) ? ' data-line-take=",
                   "(r.line_id != null) ? ' data-line-take=")],
  ['recordings-harness.js', 'the counter goes back to counting everything',
    s => s.replace("var ownCount = recs.filter(function(r) { return r.line_id == null && !r.section; }).length;",
                   "var ownCount = recs.length;")],
  // forget() is what stops a deleted take leaving a chip behind that plays
  // nothing. It has to sweep both stores, across every song.
  // One line, not a block: Index.html is CRLF throughout, and a multi-line
  // anchor written with \n matches nothing in it. This went in as a block
  // first and came back STALE.
  // The one that reached live data: a standalone songbook's item id is
  // sbsong_<songId>_<idx>, and chopping it at '--' leaves it whole, so
  // the take is filed against a song that does not exist.
  ['recordings-harness.js', 'the item id is chopped instead of asked',
    s => s.replace("    if (song.songId) return String(song.songId);\r\n", "")],
  ['recordings-harness.js', 'a deleted take is left in the drafts',
    s => s.replace('R._drafts[sid] = R._drafts[sid].filter(function(t) { return String(t.id) !== String(id); });',
                   'R._drafts[sid] = R._drafts[sid];')],

  // The phone songbook. Tapping either of the two choir songs in the
  // contents did nothing: a song showing its choir parts keeps its lyrics
  // page in the document with display:none, and a hidden element measures
  // as all zeros, so the scroll resolved to the top of the book. Three
  // songs out of five worked perfectly, which is why it read as "the
  // first two songs are broken".
  ['songbook-fold-harness.js', 'the contents goes back to the hidden lyrics page',
    s => s.replace('  function _sbVisiblePage(songId) {',
                   "  function _sbVisiblePage(songId) { return document.getElementById('sbPage-' + songId);")],
  // The two skips are not alternatives: one is for a page hidden by a
  // stylesheet rule, the other for a modal that has not been laid out at
  // all. The harness has a fixture for each.
  ['songbook-fold-harness.js', 'a page hidden by a rule is taken as visible',
    s => s.replace('        if (laidOut && el.getClientRects && !el.getClientRects().length) continue;\r\n', '')],
  ['songbook-fold-harness.js', 'display:none stops counting before layout',
    s => s.replace("        if (el.style && el.style.display === 'none') continue;\r\n", '')],
  // Landing under the title bar instead of on it reads as the wrong song.
  ['songbook-fold-harness.js', 'the contents lands on the sheet, not the song',
    s => s.replace("    var unit = (page.closest && page.closest('.sb-song-unit')) || page;",
                   '    var unit = page;')],
  ['songbook-fold-harness.js', 'tapping a folded song leaves it folded',
    s => s.replace('    sbExpandSong(songId);           // a folded song has nothing to scroll to\r\n', '')],
  ['songbook-fold-harness.js', 'the phone book opens with every song unfolded',
    s => s.replace('    if (!(sid in _sbFolded)) _sbFolded[sid] = true;',
                   '    if (!(sid in _sbFolded)) _sbFolded[sid] = false;')],
  ['songbook-fold-harness.js', 'a desktop folds its songs away too',
    s => s.replace("    return !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches);",
                   '    return true;')],
  // The zoom transform's bottom margin is computed from the wrap's height.
  // Left stale, the book keeps the scroll room of pages it is not showing.
  ['songbook-fold-harness.js', 'the book is not re-measured after folding',
    s => s.replace('    sbApplyZoom();\r\n    if (!folded) sbRedrawSong(sid);',
                   '    if (!folded) sbRedrawSong(sid);')],
  // Folding by display:none would empty every page-break marker's
  // offsetTop to 0 and pile them at the top of the song.
  ['songbook-fold-harness.js', 'folding takes the pages out of the layout',
    s => s.replace('      max-height:0 !important; overflow:hidden !important;',
                   '      display:none !important;')],
  ['songbook-fold-harness.js', 'the contents card goes back to a fluid width',
    s => s.replace('      width:794px; max-width:794px; min-height:0;',
                   '      width:100%; max-width:820px; min-height:0;')],
  // A contents of five songs padded out to A4 is most of a screenful of
  // blank paper to swipe past before the book starts.
  ['songbook-fold-harness.js', 'the contents card is padded out to a full sheet',
    s => s.replace('      width:794px; max-width:794px; min-height:0;',
                   '      width:794px; max-width:794px; min-height:1123px;')],
  // max-height cannot shrink a border-box below its own padding, and the
  // sheet carries 48px under the words.
  ['songbook-fold-harness.js', 'a sliver of blank paper is left under each folded song',
    s => s.replace('      padding:0 !important;\r\n', '')],
  // The chevron on a desktop is a control for folding away a sheet that
  // is already entirely on screen.
  ['songbook-fold-harness.js', 'the fold chevron turns up on the desktop too',
    s => s.replace('  .sb-unit-fold { display:none; }', '  .sb-unit-fold { display:inline-flex; }')],
  // The desktop contents card was never the problem; widening it there
  // would narrow it, since the desktop body is wider than a sheet.
  ['songbook-fold-harness.js', 'the desktop contents card is resized as well',
    s => s.replace('box-shadow:0 2px 16px rgba(0,0,0,0.1); width:100%; max-width:820px; overflow:hidden; }',
                   'box-shadow:0 2px 16px rgba(0,0,0,0.1); width:794px; max-width:794px; overflow:hidden; }')],

  // The control bar. Clipping it is what cut Liturgist Notes and Reset
  // Layout in half, and what made the media badge's dropdown -- absolutely
  // positioned inside that row -- open into the clip and show nothing.
  ['songbook-fold-harness.js', 'the control bar is clipped again',
    s => s.replace('      overflow:visible !important; flex-wrap:wrap !important; }',
                   '      overflow:hidden !important; flex-wrap:wrap !important; }')],
  ['songbook-fold-harness.js', 'the tool rows scroll out of sight instead of wrapping',
    s => s.replace('      flex:1 1 100% !important; flex-wrap:wrap !important; overflow:visible !important;',
                   '      flex:1 1 100% !important; flex-wrap:nowrap !important; overflow:hidden !important;')],
  ['songbook-fold-harness.js', 'the buttons shrink back to slivers',
    s => s.replace('      font-size:.78rem !important; padding:0 12px !important; min-height:36px !important;',
                   '      font-size:.6rem !important; padding:0 12px !important; min-height:28px !important;')],
  ['songbook-fold-harness.js', 'the red media badge leads the row again',
    s => s.replace('  .sb-page-header-btns > .sb-badge-rm-wrap { order: 2; }',
                   '  .sb-page-header-btns > .sb-badge-rm-wrap { order: 0; }')],
  ['songbook-fold-harness.js', 'there is no way back to the contents',
    s => s.replace('class="sb-attach-btn sb-to-index" onclick="WO.sbScrollToIndex()"',
                   'class="sb-attach-btn sb-to-index-x" onclick="WO.sbScrollToIndex()"')],
  // Eleven buttons at a size you can hit came to 305px of controls above
  // the song. Four stay out; the rest are one tap away -- and a desktop,
  // where the row fits on one line, discloses nothing.
  ['songbook-fold-harness.js', 'the occasional tools are back on the phone bar',
    s => s.replace('#songbookLiveModal .sb-page-controls-bar:not(.sb-ctrl-open) .sb-litlog-btn {\r\n      display:none !important; }',
                   '#songbookLiveModal .sb-page-controls-bar:not(.sb-ctrl-open) .sb-litlog-btn {\r\n      opacity:.5 !important; }')],
  ['songbook-fold-harness.js', 'a desktop grows a More button it does not need',
    s => s.replace('  .sb-ctrl-more { display: none !important; }',
                   '  .sb-ctrl-more { display: inline-flex !important; }')],
  ['songbook-fold-harness.js', 'Record is folded away with the occasional tools',
    s => s.replace('"sb-attach-btn sb-rec-cta" onclick="WO.sbOpenRecordings',
                   '"sb-attach-btn sb-rec-cta sb-ctrl-2nd" onclick="WO.sbOpenRecordings')],
  ['songbook-fold-harness.js', 'Attach stays out on the phone bar',
    s => s.replace('"sb-attach-btn sb-ctrl-2nd" onclick="WO.sbAttachFile(',
                   '"sb-attach-btn" onclick="WO.sbAttachFile(')],
  // A fixed element inside a transformed ancestor is positioned against
  // that transform. The songbook has two of them.
  ['songbook-fold-harness.js', 'the media menu goes back to fixed positioning',
    s => s.replace("      drop.style.display = 'flex';\r\n      if (caret) caret.style.transform = 'rotate(180deg)';",
                   "      drop.style.display = 'flex';\r\n      if (caret) caret.style.transform = 'rotate(180deg)';\r\n      var _p = drop.getBoundingClientRect(); drop.style.position = 'fixed';")],
  ['songbook-fold-harness.js', 'closing the others goes back to sweeping the page',
    s => s.replace("    var host = document.querySelector('.sb-page-controls-bar[data-song-id=\"' + songId + '\"]')\r\n            || $('sbPage-' + songId);",
                   "    var host = $('sbPage-' + songId);")],
  ['songbook-fold-harness.js', 'the menu hangs off the pill again',
    s => s.replace('    #songbookLiveModal .sb-badge-wrap { position:static !important; }',
                   '    #songbookLiveModal .sb-badge-wrap { position:relative !important; }')],

  // What Browse online searches for: the song, its artist, and the word
  // that turns a song into a chord sheet.
  ['songbook-live-harness.js', 'the search forgets the word chords',
    s => s.replace("            String((song && song.artist) || '').trim(), 'chords']",
                   "            String((song && song.artist) || '').trim()]")],
  ['songbook-live-harness.js', 'the search forgets the artist',
    s => s.replace("    return [String((song && song.title) || '').trim(),\r\n            String((song && song.artist) || '').trim(), 'chords']",
                   "    return [String((song && song.title) || '').trim(), 'chords']")],
  ['songbook-live-harness.js', 'an absent artist leaves a gap in the search',
    s => s.replace('      .filter(Boolean).join(\' \');', "      .join(' ');")],
  // ── The Sunday bulletin ──────────────────────────────────────────
  // It is printed, handed out, and never checked against the roster
  // again, so every one of these is a wrong name on a real page.
  // The page is a fixed A4 box, so anything that does not fit is simply
  // gone -- and only on paper, where nobody looks before Sunday.
  // Placeholders belong to the editor. Unscoped, an un-typed theme verse
  // printed the words "The theme verse" across the masthead.
  // ── A change reaching a projection already running ───────────────
  // Every one of these is a screen a congregation is looking at.
  // Every keystroke in the builder reaching a running projection is what
  // the operator asked to stop: half a line in front of a congregation.
  ['live-projection-harness.js', 'a half-written line reaches the wall again',
    s => s.replace('      if (_lbdTypingHeld(res.template && res.template.lbdTyping, _edClientId, Date.now())) return;\r\n', '')],
  ['live-projection-harness.js', 'the hold is asked only after the diff is worked out',
    s => s.replace('      if (_lbdTypingHeld(res.template && res.template.lbdTyping, _edClientId, Date.now())) return;\r\n', '')
          .replace('      var seen = _orderSyncSeen[oid];',
                   '      if (_lbdTypingHeld(res.template && res.template.lbdTyping, _edClientId, Date.now())) return;\r\n      var seen = _orderSyncSeen[oid];')],
  // A mark nobody comes back to would freeze the order for everybody.
  ['live-projection-harness.js', 'a mark left behind holds the order for ever',
    s => s.replace('    return (now - mark.at) < LBD_TYPING_HOLD;', '    return true;')],
  ['live-projection-harness.js', 'the hold is cut to a couple of seconds',
    s => s.replace('  var LBD_TYPING_HOLD = 180000;', '  var LBD_TYPING_HOLD = 2000;')],
  ['live-projection-harness.js', 'our own typing holds our own screen',
    s => s.replace('    if (mark.by && me && mark.by === me) return false;   // our own typing', '')],
  // The mark has to be written by the save, or it goes stale while the
  // typing is still going on and the words escape mid-sentence.
  ['live-projection-harness.js', 'the mark is never stamped by a save',
    s => s.replace('    _lbdMarkTyping();\r\n', '')],
  ['live-projection-harness.js', 'the mark is never taken off again',
    s => s.replace('    if (t.lbdTyping) delete t.lbdTyping;', '')],
  // A section title is not the congregation's words.
  ['live-projection-harness.js', 'a title or a search box counts as typing',
    s => s.replace("    return f === 'slide' || f === 'content-text';", '    return !!f;')],
  ['live-projection-harness.js', 'anything focused anywhere on the page counts',
    s => s.replace('    if (!host || !ae || !host.contains(ae) || !ae.isContentEditable) return false;',
                   '    if (!host || !ae) return false;')],
  // Done has to save at once: until the save lands, every other screen is
  // still holding the words back.
  ['live-projection-harness.js', 'Done does not confirm anything',
    s => s.replace('    if (_lbdWasTyping && !typingNow) { _lbdWasTyping = false; _lbdConfirmTyping(); }', '')],
  ['live-projection-harness.js', 'leaving the words is decided by a different question',
    s => s.replace('    var typingNow = _lbdTypingNow();', "    var typingNow = !!f;")],
  ['live-projection-harness.js', 'the confirmed words wait out the autosave',
    s => s.replace('    clearTimeout(_autoSaveTimer);\r\n    _autoSaveTimer = null;\r\n    saveCurrentOrder(true);',
                   '    autoSaveOrder();')],
  ['live-projection-harness.js', 'a songbook pseudo-order is saved as a service',
    s => s.replace('    if (!currentOrderData || _sbStandaloneId) return;\r\n    if (!currentOrderData.template || !currentOrderData.template.lbdTyping) return;',
                   '    if (!currentOrderData) return;\r\n    if (!currentOrderData.template || !currentOrderData.template.lbdTyping) return;')],
  // The bug itself: the words changed everywhere except the one place a
  // congregation reads them.
  // Through _sbSlidesFollow since 2026-11-12 (gotcha 93).
  ['live-projection-harness.js', 'saving the words leaves the slides as they were',
    s => s.replace('    // running projection, so the slide is sent again (gotcha 82).\r\n    _sbSlidesFollow(song, before);\r\n', '    // running projection, so the slide is sent again (gotcha 82).\r\n')],
  ['live-projection-harness.js', 'the rebuild runs after the save that reads the DOM',
    s => s.replace('    // running projection, so the slide is sent again (gotcha 82).\r\n    _sbSlidesFollow(song, before);\r\n', '    // running projection, so the slide is sent again (gotcha 82).\r\n')
          .replace('    renderSongbookLive();\r\n  }\r\n  // The editor closed',
                   '    renderSongbookLive();\r\n    _sbSlidesFollow(song, before);\r\n  }\r\n  // The editor closed')],
  ['live-projection-harness.js', 'the wall is not sent the slide again',
    s => s.replace("    if (typeof _lcdReproject === 'function') { try { _lcdReproject(); } catch (e) {} }", '')],
  // song.lyrics here is the Songbook's own words, chords and all.
  ['live-projection-harness.js', 'the rebuild takes the Songbook chords away',
    s => s.replace('    refreshSongSlidesInOrder(song.id, now, { keepLyrics: true });',
                   '    refreshSongSlidesInOrder(song.id, now);')],
  ['live-projection-harness.js', 'keepLyrics is accepted and ignored',
    s => s.replace('    if (!(opts && opts.keepLyrics)) song.lyrics = newLyrics;', '    song.lyrics = newLyrics;')],
  // A heading the operator typed is not the parser's to throw away.
  ['live-projection-harness.js', 'a typed heading is lost on every re-split',
    s => s.replace("               header: slide.header || was.header || '', background: was.background || '' };",
                   "               header: slide.header || '', background: was.background || '' };")],
  ['live-projection-harness.js', 'the slide background is lost with it',
    s => s.replace("               header: slide.header || was.header || '', background: was.background || '' };",
                   "               header: slide.header || was.header || '', background: '' };")],
  // A chord line on the wall is sheet music in front of a congregation.
  ['live-projection-harness.js', 'the chords go up with the words',
    s => s.replace('      return !line.trim() || !isChordLineGlobal(line);', '      return true;')],
  ['live-projection-harness.js', 'the blank lines go, and the slides break elsewhere',
    s => s.replace('      return !line.trim() || !isChordLineGlobal(line);', '      return !!line.trim() && !isChordLineGlobal(line);')],
  // "Am" is also the word "am", and both of these are real lyrics.
  ['live-projection-harness.js', 'a looser test eats "Am I not still the same"',
    s => s.replace('      return !line.trim() || !isChordLineGlobal(line);', '      return !line.trim() || !/^[A-G]/.test(line.trim());')],
  ['live-projection-harness.js', 'with no detector the words are dropped instead of kept',
    s => s.replace("    if (typeof isChordLineGlobal !== 'function') return lines.join('\\n');", '')],
  // The gap itself: the editor opens EMPTY on a song that has words, and
  // the next Save writes that emptiness over the song.
  ['lyrics-editor-harness.js', 'the editor opens without the song’s words',
    s => s.replace("  var lyrics = songData[mode].lyrics || '';\r\n\r\n  textarea.value = lyrics;",
                   "  var lyrics = songData[mode].lyrics || '';")],
  ['lyrics-editor-harness.js', 'a song with no words opens as the word undefined',
    s => s.replace("  var lyrics = songData[mode].lyrics || '';\r\n\r\n  textarea.value",
                   "  var lyrics = songData[mode].lyrics;\r\n\r\n  textarea.value")],
  // Undo must start from what is on screen, or one press restores another song.
  ['lyrics-editor-harness.js', 'undo starts from somewhere other than the words',
    s => s.replace('  lyricsHistory = [lyrics];', "  lyricsHistory = [''];")],
  // Without the reset, opening song B after transposing song A moves B's
  // chords from A's baseline.
  ['lyrics-editor-harness.js', 'the transposition carries over from the song before',
    s => s.replace("  currentSlideIndex = 0;\r\n  originalLyrics = '';\r\n  currentTransposeSemitones = 0;",
                   '  currentSlideIndex = 1;')],
  ['lyrics-editor-harness.js', 'the key picker keeps the last song’s key',
    s => s.replace("  if (transposeSelect) transposeSelect.value = '';", '')],
  // gotcha 63: an editor opens on the FIRST character, not the last.
  ['lyrics-editor-harness.js', 'the cursor is left at the end of the song',
    s => s.replace('    renderRichEditor(lyrics);\r\n    richEditor.focus();\r\n    lhcCaretToStart(richEditor);',
                   '    renderRichEditor(lyrics);\r\n    richEditor.focus();')],
  ['lyrics-editor-harness.js', 'the pad is drawn from something other than the words',
    s => s.replace('    renderRichEditor(lyrics);\r\n    richEditor.focus();',
                   "    renderRichEditor('');\r\n    richEditor.focus();")],
  ['lyrics-editor-harness.js', 'the outline is built from something else',
    s => s.replace('  _lyricsRenderOutline(lyrics);', "  _lyricsRenderOutline('');")],
  ['lyrics-editor-harness.js', 'the docs panel is told the wrong song',
    s => s.replace('  renderLyricsEditorDocs(mode);', "  renderLyricsEditorDocs('edit');")],
  ['lyrics-editor-harness.js', 'the song name keeps the spaces around it',
    s => s.replace("(src && src.value.trim()) || ''", "(src && src.value) || ''")],
  // Reading a chord sheet out of the file instead of asking a model. Every
  // one of these is a real thing that broke a first draft, measured against
  // the pdf.js capture in tools/fixtures.
  ['sheet-grid-harness.js', 'a space 17.59pt wide votes on the character advance',
    s => s.replace('    if (!/\\S/.test(its[i].s) || !(its[i].w > 0)) continue;',
                   '    if (!(its[i].w > 0)) continue;')],
  ['sheet-grid-harness.js', 'the baseline wobble splits one printed line in two',
    s => s.replace('Math.abs(its[i].y - cur.y) > 3', 'Math.abs(its[i].y - cur.y) > 0.5')],
  ['sheet-grid-harness.js', 'the items are trusted to arrive in y order',
    s => s.replace('  its.sort(function(p, q) { return q.y - p.y || p.x - q.x; });', '')],
  ['sheet-grid-harness.js', 'a word the PDF split is rejoined with a space in it',
    s => s.replace("      if (col > line.length) line += new Array(col - line.length + 1).join(' ');",
                   "      if (col > line.length) line += new Array(col - line.length + 1).join(' ');\r\n      else if (line.length) line += ' ';")],
  ['sheet-grid-harness.js', 'no gap is ever wide enough to be a blank line',
    s => s.replace('median * 1.6', 'median * 5')],
  ['sheet-grid-harness.js', 'the page margin is left on every line',
    s => s.replace('    for (i = 0; i < src.length; i++) src[i] = src[i].slice(indent);', '')],
  ['sheet-grid-harness.js', 'the capo line is left in the words',
    s => s.replace('    if (i < 6 && /^capo\\s*\\d+$/i.test(t)) continue;', '')],
  ['sheet-grid-harness.js', 'a PDF is still announced as a photograph',
    s => s.replace("  if (_asmSourceKind === 'pdf') return 'Scanned from your PDF.';", '')],
  ['sheet-grid-harness.js', 'a Word document is announced as a photograph',
    s => s.replace("  if (_asmSourceKind === 'docx') return 'Read from your Word document.';", '')],
  ['sheet-grid-harness.js', 'a two-column page is read straight through anyway',
    s => s.replace('if (near >= at.length * 0.8) return { ok: false, why: ',
                   'if (false) return { ok: false, why: ')],
  // The operator's own report: "Verse:" was not remembered as a section.
  ['lyrics-editor-harness.js', 'a colon makes it an ordinary lyric again',
    s => s.replace("  var m = t.match(/^([A-Za-z]+(?:[ -]?[A-Za-z]+)?)[ \\t]*(\\d*)[ \\t]*[:.]?[ \\t]*$/);",
                   "  var m = t.match(/^([A-Za-z]+(?:[ -]?[A-Za-z]+)?)[ \\t]*(\\d*)[ \\t]*$/);")],
  // The colon has to END the line or a sung line is swallowed.
  ['lyrics-editor-harness.js', 'a line that merely starts with Chorus: is eaten',
    s => s.replace("[ \\t]*[:.]?[ \\t]*$/);", "[ \\t]*[:.]?/);")],
  ['lyrics-editor-harness.js', 'the section name is not spelled the app\u2019s way',
    s => s.replace("  return '[' + word + (m[2] ? ' ' + m[2] : '') + ']';",
                   "  return '[' + m[1] + (m[2] ? ' ' + m[2] : '') + ']';")],
  ['lyrics-editor-harness.js', 'the number on a section is dropped',
    s => s.replace("  return '[' + word + (m[2] ? ' ' + m[2] : '') + ']';", "  return '[' + word + ']';")],
  ['lyrics-editor-harness.js', 'any single word becomes a section',
    s => s.replace("  if (!word) return null;", "  var word = word || m[1];")],
  // Without the rewrite on save nothing is remembered: every reader of a
  // stored song looks for brackets.
  ['lyrics-editor-harness.js', 'the save no longer writes the tag out',
    s => s.replace('  var lyrics = lhcNormaliseSectionTags(textarea.value);', '  var lyrics = textarea.value;')],
  ['lyrics-editor-harness.js', 'the pad is left showing something else',
    s => s.replace('  var lyrics = lhcNormaliseSectionTags(textarea.value);\r\n  textarea.value = lyrics;',
                   '  var lyrics = lhcNormaliseSectionTags(textarea.value);')],
  ['lyrics-editor-harness.js', 'the outline goes back to brackets only',
    s => s.replace("    var tag = (typeof lhcSectionTag === 'function') ? lhcSectionTag(line) : null;",
                   "    var tag = /^\\s*\\[([^\\]]+)\\]\\s*$/.test(line) ? line.trim() : null;")],
  ['lyrics-editor-harness.js', 'the pad draws the raw line instead of the tag',
    s => s.replace('    var tag = lhcSectionTag(trimmed);', '    var tag = /^\\[.+\\]$/.test(trimmed) ? trimmed : null;')],
  // A chord row's spacing IS the grid it is read by (gotcha 38).
  ['lyrics-editor-harness.js', 'every line is trimmed on the way out',
    s => s.replace('    return lhcSectionTag(line) || line;', '    return lhcSectionTag(line) || line.trim();')],
  ['lyrics-editor-harness.js', 'CRLF words come back as LF',
    s => s.replace("  var nl = src.indexOf('\\r\\n') >= 0 ? '\\r\\n' : '\\n';", "  var nl = '\\n';")],
  // The editor's two old detectors, and the importer's own reader.
  ['lyrics-editor-harness.js', 'the editor keeps a word list of its own again',
    s => s.replace('    return !!lhcSectionTag(line);',
                   '    return /^(verse|chorus|bridge|pre-?chorus|ending|outro|intro|tag|interlude)(\\s*\\d*)?$/i.test(line.trim());')],
  ['lyrics-editor-harness.js', 'the importer reads sections its own way again',
    s => s.replace('    return lhcSectionTag(line);\r\n  }',
                   "    var m = line.trim().match(/^(verse|chorus|bridge)\\s*(\\d*)/i);\r\n    return m ? '[' + m[1] + ']' : null;\r\n  }")],
  ['lyrics-editor-harness.js', 'the importer\u2019s extra words are lost in the move',
    s => s.replace("  hook: 'Hook', turn: 'Turn', breakdown: 'Breakdown'\r\n", '')],
  // The operator's own report: a chord written with the MUSIC SHARP SIGN
  // was not recognised at all.
  ['lyrics-editor-harness.js', 'the sharp sign is not read as a sharp',
    s => s.replace("  return String(text == null ? '' : text).replace(/\\u266f/g, '#').replace(/\\u266d/g, 'b');", "  return String(text == null ? '' : text);")],
  ['lyrics-editor-harness.js', 'the flat sign is left alone',
    s => s.replace(".replace(/\\u266d/g, 'b');", ';')],
  // Worse than not recognising it: recognising it and moving it wrongly.
  ['lyrics-editor-harness.js', 'a sharp-sign chord transposes a semitone out',
    s => s.replace('  chord = lhcChordAscii(chord);\r\n  var match = chord.match', '  var match = chord.match')],
  ['lyrics-editor-harness.js', 'the token test reads the raw token',
    s => s.replace("  var t = lhcChordAscii(tok).replace(/[()|\\-:.]/g, '');", "  var t = (tok || '').replace(/[()|\\-:.]/g, '');")],
  // The pad: --sb was doing the look AND the hiding, so the song form
  // could not have one without the other.
  ['lyrics-editor-harness.js', 'the song form goes back to the plain dark pad',
    s => s.replace("    modal.classList.add('lyrics-editor-modal--sheet');\r\n  }", '  }')],
  ['lyrics-editor-harness.js', 'the Songbook loses the look it had',
    s => s.replace("    modal.classList.add('lyrics-editor-modal--sb');\r\n    modal.classList.add('lyrics-editor-modal--sheet');",
                   "    modal.classList.add('lyrics-editor-modal--sb');")],
  ['lyrics-editor-harness.js', 'the look goes back onto --sb, hiding the preview with it',
    s => s.replace('.lyrics-editor-modal--sheet .lyrics-rich-editor', '.lyrics-editor-modal--sb .lyrics-rich-editor')],
  // The preview: a second opinion about where a slide ends.
  ['lyrics-editor-harness.js', 'the preview cuts its own slides again',
    s => s.replace('  var fromLcd = _lyrSlidesFromLcd(text, getSectionType);', '  var fromLcd = null;')],
  ['lyrics-editor-harness.js', 'the splitter is not lent out',
    s => s.replace('\r\n    parseLyricsIntoSlides: parseLyricsIntoSlides,', '')],
  ['lyrics-editor-harness.js', 'the renderer is not lent out',
    s => s.replace('\r\n    projectionHtml: _projectionHtml,', '')],
  ['lyrics-editor-harness.js', 'the words are drawn by a copy of the rules',
    s => s.replace('    ? WO.projectionHtml(words)\r\n    : esc(words);', '    ? esc(words)\r\n    : esc(words);')],
  // A heading is never projected (gotcha 73).
  ['lyrics-editor-harness.js', 'the heading is drawn inside the slide',
    s => s.replace("'<div class=\"wo-preview-inner\">' + body + '</div>' +",
                   "'<div class=\"wo-preview-inner\"><span class=\"slide-header\"></span>' + body + '</div>' +")],
  // A long word with no space ran off the wall before gotcha 75.
  ['lyrics-editor-harness.js', 'a long word can run off the preview screen',
    s => s.replace('  .lyr-preview-screen .wo-preview-inner { max-width: 100%; overflow-wrap: break-word; text-align: center; }',
                   '  .lyr-preview-screen .wo-preview-inner { text-align: center; }')],
  // Presenting from the overlay was not counted as being on air at all --
  // measured: overlayShown true, fullscreenElement false, _lcdOnAir() false.
  ['live-projection-harness.js', 'presenting from the overlay is not on air',
    s => s.replace("    if (ovl && ovl.classList.contains('show')) return true;", '    if (false) return true;')],
  ['live-projection-harness.js', 'the notice may cross a windowed presenter overlay',
    s => s.replace("    if (povl && povl.classList.contains('show')) return true;", '    if (false) return true;')],
  // The overlay reads DOM nodes captured when Project was pressed; the
  // redraw replaces them, so without a repaint it shows the old words.
  ['live-projection-harness.js', 'the overlay is left on the nodes it captured',
    s => s.replace('    if (_wofsRefresh()) return true;\r\n', '')],
  ['live-projection-harness.js', 'the repaint comes after the already-projected shortcut',
    s => s.replace('    if (_wofsRefresh()) return true;\r\n', '')
          .replace('    _lcdProjected = text;\r\n    updateProjectionPreview',
                   '    _lcdProjected = text;\r\n    if (_wofsRefresh()) return true;\r\n    updateProjectionPreview')],
  ['live-projection-harness.js', 'the overlay is repainted even while it is closed',
    s => s.replace("    if (!overlay || !overlay.classList.contains('show')) return false;", '    if (!overlay) return false;')],
  ['live-projection-harness.js', 'the rebuilt list is never put back',
    s => s.replace('    _wofsSlides = rebuilt;\r\n', '')],
  // Landing on the same index jumps the congregation when a slide above
  // the one being shown was added or removed.
  ['live-projection-harness.js', 'the overlay lands on the same index, not the same slide',
    s => s.replace('    var at = wasKey ? _wofsKeys(rebuilt).indexOf(wasKey) : -1;', '    var at = -1;')],
  ['live-projection-harness.js', 'the slide list is not rebuilt from the page at all',
    s => s.replace('    var rebuilt = _buildWofsSlides();', '    var rebuilt = _wofsSlides;')],
  // A key that cannot tell one slide of a song from the next finds the
  // wrong one; a count that runs across the service never finds it again.
  ['live-projection-harness.js', 'every slide of one item gets the same key',
    s => s.replace("      return 'box:' + k + ':' + n;", "      return 'box:' + k;")],
  ['live-projection-harness.js', 'the slide count runs across the whole service',
    s => s.replace('      var n = seen[k] = (seen[k] || 0) + 1;', '      var n = seen.__all = (seen.__all || 0) + 1;')],
  ['live-projection-harness.js', 'a sermon slide forgets which page it is',
    s => s.replace("      if (e.type === 'ppt') return 'ppt:' + (e.sectionId || '') + ':' + e.slideIndex;",
                   "      if (e.type === 'ppt') return 'ppt:' + (e.sectionId || '');")],
  // The tick never ran at all: #worshipOrderView is position:fixed in Full
  // Screen, and offsetParent is null for a fixed element.
  ['live-projection-harness.js', 'the sync never runs during a projection at all',
    s => s.replace('    if (!view || !view.getClientRects().length) return;', '    if (!view || view.offsetParent === null) return;')],
  ['live-projection-harness.js', 'a hidden tab stops syncing while the wall is lit',
    s => s.replace("        !(typeof _lcdOnAir === 'function' && _lcdOnAir())) return;", '        true) return;')],
  ['live-projection-harness.js', 'the on-air call throws if the blocks are split',
    s => s.replace("!(typeof _lcdOnAir === 'function' && _lcdOnAir())", '!_lcdOnAir()')],
  // The selected item IS the projected one, so deferring it made the
  // operator's exact case the one case that could never apply.
  ['live-projection-harness.js', 'an edit to the projecting slide is deferred again',
    s => s.replace('          (loc && (!_ORDER_SYNC_REMOVABLE[loc.kind] || loc.unaddressable))) {',
                   '          (loc && (!_ORDER_SYNC_REMOVABLE[loc.kind] || loc.unaddressable)) ||\r\n          (selKey && loc && loc.domKey === selKey)) {')],
  // Removing the slide on the wall is different: it would leave nothing.
  ['live-projection-harness.js', 'the projecting slide can be yanked out from under the wall',
    s => s.replace('          (selKey && loc.domKey === selKey)) {', '          false) {')],
  // A redraw replaces the nodes, and the selection goes with them.
  ['live-projection-harness.js', 'the projection is lost when its slide is redrawn',
    s => s.replace('    _orderSyncRestoreLive(liveSel);', '')],
  ['live-projection-harness.js', 'nothing is remembered to put back',
    s => s.replace('    var liveSel = _orderSyncRememberLive();', '    var liveSel = null;')],
  ['live-projection-harness.js', 'the slide is put back without being projected',
    s => s.replace('    try { selectSlideBox(box); } catch (e) { return false; }', "    try { box.classList.add('selected'); } catch (e) { return false; }")],
  ['live-projection-harness.js', 'the same slide is re-selected over and over',
    s => s.replace("    if (!box || box.classList.contains('selected')) return false;", '    if (!box) return false;')],
  ['live-projection-harness.js', 'the rail jumps to the top on every change',
    s => s.replace("    if (typeof _lcdRailHoldScroll === 'function') _lcdRailHoldScroll();", '')],
  ['live-projection-harness.js', 'projecting stands the sync down again, as it did',
    s => s.replace('    if (_lbdIsActive()) return true;', '    if (_orderSyncProjecting()) return true;\r\n    if (_lbdIsActive()) return true;')],
  // The worse of the two failures: the operator's list says it is done
  // while the wall keeps the old words.
  ['live-projection-harness.js', 'the schedule updates but the wall does not',
    s => s.replace('        try { _lcdReproject(); } catch (e) { console.warn(\'[OrderSync] reproject:\', e); }', '')],
  ['live-projection-harness.js', 'a half-typed line goes up in front of the church',
    s => s.replace("    if (content.querySelector('textarea')) return false;", '')],
  ['live-projection-harness.js', 'the wall is re-sent words it is already showing',
    s => s.replace('    if (text === _lcdProjected) return false;', '')],
  // The operator projects through the Project button's own window, which
  // leaves this page out of fullscreen entirely.
  ['live-projection-harness.js', 'only fullscreen counts as being on air',
    s => s.replace('      if (typeof projectionWindow !== \'undefined\' && projectionWindow && !projectionWindow.closed) return true;', '')],
  ['live-projection-harness.js', 'a device in LCD Projection never subscribes',
    s => s.replace('      try { sbStartRealtimeSync(); } catch (e) { /* the poll still covers it */ }', '')],
  ['live-projection-harness.js', 'a second channel is opened over a live one',
    s => s.replace("        typeof sbRealtimeChannel !== 'undefined' && !sbRealtimeChannel) {", '        true) {')],
  ['live-projection-harness.js', 'a save no longer tells the other devices',
    s => s.replace('        try { if (window._orderTouchSend) window._orderTouchSend(id); } catch (e) {}', '')],
  ['live-projection-harness.js', 'the nudge is not listened for',
    s => s.replace("      .on('broadcast', { event: 'order_touch' }, function(msg) {", "      .on('broadcast', { event: 'zz_never' }, function(msg) {")],
  // A tick must see a difference twice before it trusts it, so one nudge
  // alone would only ever arm the check.
  ['live-projection-harness.js', 'a nudge only arms the check and never fires it',
    s => s.replace('          setTimeout(function() { _orderSyncTick(); }, 700);', '')],
  ['live-projection-harness.js', 'the poll fallback is taken away',
    s => s.replace('var ORDER_SYNC_MS = 4000;', 'var ORDER_SYNC_MS = 400000;')],
  // The editor's own placeholder once went up in front of a church.
  ['live-projection-harness.js', 'the editor placeholder can reach the wall again',
    s => s.replace("           el.textContent.trim() !== 'Double-click to add content';", '           true;')],
  ['live-projection-harness.js', 'the rail preview and the wall disagree about what counts',
    s => s.replace('      .filter(_lcdIsSlideLine)\r\n      .map(function(l) { return l.textContent.trim(); })', '      .map(function(l) { return l.textContent.trim(); })')],
  // The app's own chrome must never appear on a projected screen.
  ['live-projection-harness.js', 'a banner shows over a live projection',
    s => s.replace('    if (_orderSyncProjecting()) return;', '')],

  // An auto LEFT margin against a fixed RIGHT one pushes a box right, so
  // the bulletin sat off-centre at every zoom.
  ['bulletin-harness.js', 'the page is pushed off centre again',
    s => s.replace("      box.style.width = Math.round(A4_W * scale) + 'px';",
                   "      stage.style.marginRight = (A4_W * scale - A4_W) + 'px';")],
  // The sanitiser is the only thing between a stored row and the page.
  ['bulletin-harness.js', 'an image is allowed back into a typed field',
    s => s.replace('var RICH_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, SPAN: 1 };',
                   'var RICH_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, SPAN: 1, IMG: 1 };')],
  ['bulletin-harness.js', 'typed text is written back as markup, not words',
    s => s.replace('if (c.nodeType === 3) { out += _esc(c.nodeValue); continue; }',
                   'if (c.nodeType === 3) { out += c.nodeValue; continue; }')],
  ['bulletin-harness.js', 'any style at all survives a save',
    s => s.replace("  var RICH_STYLES = ['color', 'fontFamily', 'fontWeight', 'fontStyle', 'textDecoration'];",
                   "  var RICH_STYLES = ['color', 'fontFamily', 'fontWeight', 'fontStyle', 'textDecoration', 'background', 'fontSize'];")],
  ['bulletin-harness.js', 'a pasted block becomes a block on the bulletin',
    s => s.replace("      if (tag === 'DIV' || tag === 'P') {", "      if (false) {")],
  // Undo: a run of typing has to be one step, and what comes back off
  // the stack has to go through the same reader as a stored row.
  ['bulletin-harness.js', 'undoing one Bold takes two presses',
    s => s.replace('if (_applying) return;', 'if (false) return;')],
  ['bulletin-harness.js', 'the applying flag is never put down',
    s => s.replace('} catch (e) { return; } finally { _applying = false; }', '} catch (e) { return; }')],
  ['bulletin-harness.js', 'undo walks back one character at a time',
    s => s.replace('if (_typeSnap == null || now - _typeAt > 1400) {', 'if (true) {')],
  ['bulletin-harness.js', 'the undo snapshot is taken after the keystroke',
    s => s.replace("      _noteTyping();\r\n      _setPath(_cur.data, el.dataset.p,",
                   "      _setPath(_cur.data, el.dataset.p,")],
  ['bulletin-harness.js', 'an undone bulletin skips the reader a load uses',
    s => s.replace('_cur.data = _sane(JSON.parse(_undo.pop()));', '_cur.data = JSON.parse(_undo.pop());')],
  ['bulletin-harness.js', 'the undo history grows without bound',
    s => s.replace('var UNDO_MAX = 60;', 'var UNDO_MAX = Infinity;')],
  ['bulletin-harness.js', 'another bulletin inherits the last one\'s history',
    s => s.replace('      _undo.length = 0; _redo.length = 0; _typeSnap = null;', '')],
  // A QR travels inside the bulletin row, so what goes in must be an
  // image and nothing else.
  // The slot opened a picker all along; nobody could tell it was a button.
  // Three fixed columns with no colgroup split evenly, so short duty
  // labels had as much room as cells holding three names.
  ['bulletin-harness.js', 'the duty labels take back the names\' width',
    s => s.replace('<colgroup><col style="width:28%"><col style="width:36%"><col style="width:36%"></colgroup>', '')],
  ['bulletin-harness.js', 'the duty column becomes the widest of the three',
    s => s.replace('<col style="width:28%"><col style="width:36%"><col style="width:36%">',
                   '<col style="width:50%"><col style="width:25%"><col style="width:25%">')],
  // The dialogue is the whole point: the sheet is 10px type.
  // Two ways to write one field is two code paths for it, and the
  // in-place one was 10px type nobody could aim at on a phone.
  ['bulletin-harness.js', 'the sheet becomes editable again',
    s => s.replace('    return \'<span class="blt-view \' + (cls || \'\') + \'" \' +',
                   '    return \'<span class="blt-view \' + (cls || \'\') + \'" contenteditable="true" \' +')],
  ['bulletin-harness.js', 'the form\'s own fields stop being editable',
    s => s.replace('contenteditable="\' + (f.rich ? \'true\' : \'plaintext-only\') + \'"',
                   'data-was-editable="\' + (f.rich ? \'true\' : \'plaintext-only\') + \'"')],
  // dblclick never fires on a phone: a double tap is a zoom and the
  // browser keeps it. Desktop-only here leaves the form unreachable on
  // the phones this is mostly read on.
  ['bulletin-harness.js', 'the form is unreachable on a phone',
    s => s.replace("      el.addEventListener('touchend', function(e) {", '      if (1) return; el.addEventListener(\'touchend\', function(e) {')],
  ['bulletin-harness.js', 'the second tap zooms the page instead of opening the form',
    s => s.replace('          e.preventDefault();          // or the second tap is a zoom', '')],
  ['bulletin-harness.js', 'the tap listener is passive and cannot stop the zoom',
    s => s.replace('      }, { passive: false });', '      });')],
  ['bulletin-harness.js', 'two taps a second apart count as a double tap',
    s => s.replace('(now - _tapAt) < 400', '(now - _tapAt) < 4000')],
  ['bulletin-harness.js', 'a block stops saying which form it opens',
    s => s.replace("_secAttr('giving')", "''")],
  ['bulletin-harness.js', 'a redraw leaves every block dead',
    s => s.replace('    _bindOpeners();', '')],
  ['bulletin-harness.js', 'tapping the QR slot opens the form over it',
    s => s.replace("        if (e.target && e.target.closest && e.target.closest('.blt-qr, .blt-x, .blt-add, .blt-pen')) return;\r\n        var now = Date.now();",
                   '        var now = Date.now();')],
  ['bulletin-harness.js', 'the pencil never appears on a touch screen',
    s => s.replace('@media (hover: none) { .blt-pen { opacity: .9; } }', '')],
  // Asked for explicitly: the middle of the screen, not the bottom.
  ['bulletin-harness.js', 'the form slides up from the bottom again',
    s => s.replace('  display: flex; align-items: center; justify-content: center; padding: 14px;',
                   '  display: flex; align-items: flex-end; justify-content: center;')],
  ['bulletin-harness.js', 'the form keeps its bottom-sheet corners',
    s => s.replace('  border-radius: 16px; display: flex; flex-direction: column;',
                   '  border-radius: 16px 16px 0 0; display: flex; flex-direction: column;')],
  ['bulletin-harness.js', 'a section can no longer be opened to edit it',
    s => s.replace('    verse: { title: ', '    zz_verse: { title: ')],
  ['bulletin-harness.js', 'the dialogue adds items its own way',
    s => s.replace('function dlgAdd(what) { addItem(what); _dlgRefresh(); }',
                   'function dlgAdd(what) { _cur.data.notices.push({}); _dlgRefresh(); }')],
  ['bulletin-harness.js', 'the dialogue removes items its own way',
    s => s.replace('function dlgRemove(what, i) { removeItem(what, i); _dlgRefresh(); }',
                   'function dlgRemove(what, i) { _cur.data.notices.splice(i, 1); _dlgRefresh(); }')],
  ['bulletin-harness.js', 'a list no longer says what kind of item it holds',
    s => s.replace("addKey: 'notice', ", '')],
  ['bulletin-harness.js', 'the page behind the dialogue stops moving as you type',
    s => s.replace('      _dlgPaint = setTimeout(function() { render(); }, 220);', '')],
  ['bulletin-harness.js', 'the formatting bar leaves the dialogue',
    s => s.replace("'<div class=\"blt-dlg__bar\">' +", "'' +")],
  ['bulletin-harness.js', 'the dialogue cannot be dismissed',
    s => s.replace("      if (e.key === 'Escape') { e.preventDefault(); closeSection(); return; }", '')],
  ['bulletin-harness.js', 'the edit pencils print on the bulletin',
    s => s.replace('.blt-capturing .blt-pen { display: none !important; }', '')],
  // A phone fitting A4 to its width lands near 45%.
  ['bulletin-harness.js', 'a phone opens at a size nobody can read',
    s => s.replace('var PHONE_ZOOM = 0.87;', 'var PHONE_ZOOM = 0.45;')],
  ['bulletin-harness.js', 'the phone zoom is forced on every visit',
    s => s.replace('if (_zoom == null && _isPhone()) _zoom = PHONE_ZOOM;', 'if (_isPhone()) _zoom = PHONE_ZOOM;')],
  ['bulletin-harness.js', 'a tablet with a coarse pointer is not treated as one',
    s => s.replace("      (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);", '      false;')],
  ['bulletin-harness.js', 'a phone opens in the middle of the duty table',
    s => s.replace('      sc.scrollLeft = 0; sc._bltScrolled = true;', '')],
  ['bulletin-harness.js', 'the QR slot reads as a placeholder again',
    s => s.replace('<span>Add QR</span>', '<span>QR code</span>')],
  ['bulletin-harness.js', 'the slot stops saying what it does on hover',
    s => s.replace('title="Choose a QR picture, or drop or paste one here"', '')],
  // A QR copied out of a banking app is on the clipboard, not in a file.
  ['bulletin-harness.js', 'a QR can no longer be dropped on the slot',
    s => s.replace('ondrop="BLT.dropQr(event,', 'data-nodrop="(')],
  ['bulletin-harness.js', 'a dropped picture navigates the page away instead',
    s => s.replace('  function dropQr(ev, i) {', '  function dropQr(ev, i) { if (1) return;')],
  ['bulletin-harness.js', 'a QR can no longer be pasted',
    s => s.replace("document.addEventListener('paste', _qrPaste);", '')],
  ['bulletin-harness.js', 'a paste no longer knows which slot it is for',
    s => s.replace("var slot = a && a.closest ? a.closest('.blt-qr') : null;", 'var slot = null;')],
  // A photograph of a QR is a megapixel file, and refusing it was the
  // old behaviour -- it is the commonest thing somebody would try.
  ['bulletin-harness.js', 'a photographed QR is refused instead of scaled',
    s => s.replace('var QR_SIDE = 512;         // a QR needs no more than this to scan', 'var QR_SIDE = 99999;')],
  ['bulletin-harness.js', 'a QR photographed on a patterned table is refused',
    s => s.replace("if (out.length > QR_MAX) out = c.toDataURL('image/jpeg', 0.85);", '')],
  ['bulletin-harness.js', 'the last resort for a noisy photo is gone',
    s => s.replace("if (out.length > QR_MAX) out = c.toDataURL('image/jpeg', 0.6);", '')],
  // A transparent PNG over the gold block loses the quiet zone a
  // scanner needs, and JPEG has no alpha at all.
  ['bulletin-harness.js', 'the QR is laid on nothing, so it will not scan',
    s => s.replace("          g.fillStyle = '#ffffff';", '')],
  ['bulletin-harness.js', 'any file at all is taken as a QR',
    s => s.replace("    if (!/^image\\//.test(file.type || '')) { _toast('That is not a picture', 'error'); return; }", '')],
  ['bulletin-harness.js', 'anything at all can be stored as the QR code',
    s => s.replace("qr: (g && typeof g.qr === 'string' && /^data:image\\//.test(g.qr)) ? g.qr : ''",
                   "qr: (g && g.qr) || ''")],
  ['bulletin-harness.js', 'a picture of any size is accepted',
    s => s.replace('var QR_MAX = 350 * 1024;', 'var QR_MAX = Infinity;')],
  ['bulletin-harness.js', 'the empty QR slot prints on the bulletin',
    s => s.replace('.blt-capturing .blt-qr--empty, .blt-capturing .blt-qr__x { display: none !important; }', '')],
  // The account, as the chapel writes it.
  ['bulletin-harness.js', 'the account name stops being bold',
    s => s.replace(".blt-give__name { font-family: 'Poppins', sans-serif; font-weight: 700;",
                   ".blt-give__name { font-family: 'Poppins', sans-serif; font-weight: 400;")],
  ['bulletin-harness.js', 'the account number loses its label',
    s => s.replace("'<div class=\"blt-give__acct\"><span class=\"blt-give__lbl\">A/C No :</span> ' +",
                   "'<div class=\"blt-give__acct\">' +")],
  ['bulletin-harness.js', 'a new bulletin forgets the chapel\'s account',
    s => s.replace("name: 'Luther House Chapel', bank: 'RHB Bank',", "name: '', bank: '',")],
  ['bulletin-harness.js', 'the announcement title goes back beside its words',
    s => s.replace("      h += '<li><div class=\"blt-notices__t\">' +", "      h += '<li><span class=\"blt-notices__t\"><b>' +")],
  ['bulletin-harness.js', 'empty fields print their placeholder text',
    s => s.replace('.blt-sheet:not(.blt-capturing) .blt-view:empty::before { content: attr(data-ph)',
                   '.blt-view:empty::before { content: attr(data-ph)')],
  // Centred overflow runs off both sides: the left of a zoomed page
  // could then never be scrolled to.
  ['bulletin-harness.js', 'a zoomed page cannot be scrolled back to its left edge',
    s => s.replace('.blt-stage { padding: 18px 8px 0; overflow-x: auto; }',
                   '.blt-stage { display: flex; justify-content: center; padding: 18px 8px 0; overflow: hidden; }')],
  ['bulletin-harness.js', 'the zoom buttons have nothing to reset to',
    s => s.replace('onclick="BLT.zoomFit()"', 'onclick="void 0"')],
  ['bulletin-harness.js', 'the bulletin opens at a fixed size instead of fitting',
    s => s.replace('var _zoom = null;', 'var _zoom = 0.7;')],
  // The PDF is always the whole A4 page, whatever the screen is showing.
  ['bulletin-harness.js', 'the PDF is captured at whatever zoom was on screen',
    s => s.replace("          pixelRatio: 2, backgroundColor: '#ffffff', width: A4_W, height: A4_H,",
                   "          pixelRatio: 2, backgroundColor: '#ffffff', width: A4_W * (_zoom || 1), height: A4_H,")],
  // Something in the app's own CSS strips list markers, so the <ol>
  // numbered nothing and the announcements ran together.
  ['bulletin-harness.js', 'the announcements lose their numbering again',
    s => s.replace('list-style: none; counter-reset: blt-n;', 'counter-reset: blt-n;')],
  ['bulletin-harness.js', 'the number is not drawn at all',
    s => s.replace('.blt-notices li::before { content: counter(blt-n) ".";', '.blt-notices li::before { content: "";')],
  ['bulletin-harness.js', 'the words are not kept clear of the number',
    s => s.replace('.blt-notices__t { flex: 1 1 auto; min-width: 0; }', '')],
  // Giving was two loose lines in the first week; a bulletin written
  // then must still open with its account details in it.
  ['bulletin-harness.js', 'the first week\'s giving details are dropped on open',
    s => s.replace('      } else if (Array.isArray(d.giving.lines)) {', '      } else if (false) {')],
  ['bulletin-harness.js', 'a new giving purpose arrives pre-filled',
    s => s.replace("d.giving.entries.push({ purpose: '', name: '', bank: '', number: '', qr: '' });",
                   "d.giving.entries.push(d.giving.entries[0]);")],
  ['bulletin-harness.js', 'an over-long bulletin loses its bottom in silence',
    s => s.replace('    _warnIfLong();', '')],
  ['bulletin-harness.js', 'the overflow check measures the page, which never grows',
    s => s.replace('var over = body ? body.scrollHeight - body.clientHeight : 0;',
                   'var over = sheet.scrollHeight - A4_H;')],
  ['bulletin-harness.js', 'the footer is shoved off the page instead of clipping',
    s => s.replace('width: 794px; height: 1123px; box-sizing: border-box; overflow: hidden;',
                   'width: 794px; height: 1123px; box-sizing: border-box;')],
  ['bulletin-harness.js', 'an offering amount wraps onto the row beneath it',
    s => s.replace('.blt-money__v { flex: 0 0 auto; white-space: nowrap; font-family',
                   '.blt-money__v { font-family')],
  ['bulletin-harness.js', 'the page ends in a white band above the footer',
    s => s.replace('.blt-main .blt-table { flex: 1 1 auto; }', '')],
  ['bulletin-harness.js', 'the first reading prints the passage as the reader',
    s => s.replace("{ key: 'read1',     label: 'First Reading',         roles: ['reader1'], ref: 'reading1' }",
                   "{ key: 'read1',     label: 'First Reading',         roles: ['reading1'], ref: 'reading1' }")],
  // The roster keeps the liturgical cell as a JSON STRING, so unwrapping
  // only objects printed the braces across the masthead.
  ['bulletin-harness.js', 'the liturgical day prints as raw JSON',
    s => s.replace("if (s.charAt(0) === '{') {", "if (false) {")],
  ['bulletin-harness.js', 'a hand-typed liturgical day disappears',
    s => s.replace("} catch (e) { /* not JSON after all: keep the text */ }", "} catch (e) { return ''; }")],
  ['bulletin-harness.js', 'a duty points at a roster role that does not exist',
    s => s.replace("roles: ['flowerarrangement']", "roles: ['flowers']")],
  ['bulletin-harness.js', 'the band loses half its players',
    s => s.replace("roles: ['pianist', 'guitarist', 'bassist', 'drummer', 'singer1', 'singer2', 'singer3', 'singer4']",
                   "roles: ['pianist', 'guitarist']")],
  // '-' in a scripture slot is the roster saying there is no psalm today.
  ['bulletin-harness.js', 'the no-psalm sentinel is tidied away',
    s => s.replace("if (v === '-' && !isScripture) return '';", "if (v === '-') return '';")],
  ['bulletin-harness.js', 'the same person rostered twice is printed twice',
    s => s.replace('if (v && names.indexOf(v) === -1) names.push(v);', 'if (v) names.push(v);')],
  // The sheet is scaled to fit the screen; scaling the SHEET rather than
  // its wrapper bakes that fraction into the printed PDF.
  ['bulletin-harness.js', 'the PDF is printed at whatever size the phone showed',
    s => s.replace("stage.style.transform = 'scale(' + scale + ')';",
                   "sheet.style.transform = 'scale(' + scale + ')';")],
  ['bulletin-harness.js', 'the editing controls print on the bulletin',
    s => s.replace('.blt-capturing .blt-x, .blt-capturing .blt-add { display: none !important; }', '')],
  // Without onConflict the upsert inserts another row on every keystroke
  // batch, and reopening the bulletin returns whichever one came back first.
  ['bulletin-harness.js', 'every save makes a second bulletin for the same Sunday',
    s => s.replace("{ onConflict: 'service_date,year' }", '{}')],
  ['bulletin-harness.js', 'a bulletin saved by an older page throws on open',
    s => s.replace('if (Array.isArray(d.notices)) b.notices = d.notices.map(function(n) {',
                   'if (d.notices) b.notices = d.notices.map(function(n) {')],
  // Opened on the last Sunday of a month, one month ahead leaves the
  // right-hand column with no service to name.
  ['bulletin-harness.js', 'the next-Sunday column runs out at a month end',
    s => s.replace('for (var k = 0; k < 3; k++) {', 'for (var k = 0; k < 1; k++) {')],

  ['songbook-live-harness.js', 'the box goes back to holding only the title',
    s => s.replace("value=\"' + escapeHtml(_sbmFindQuery(song)) +",
                   "value=\"' + escapeHtml(String(song.title || '').trim()) +")],
  // A box on a line of its own with only `.sbm-input` is 209px wide
  // under a 347px button, so the query is cut off mid-word.
  ['songbook-live-harness.js', 'the query box is laid out as a flex child again',
    s => s.replace('<input id="sbmFindQ" class="sbm-input sbm-input--block"',
                   '<input id="sbmFindQ" class="sbm-input"')],
  ['songbook-live-harness.js', 'the block class stops meaning full width',
    s => s.replace('.sbm-input--block { width: 100%; }',
                   '.sbm-input--block { width: auto; }')],

  // Getting to the songbooks, which live under seventy-two songs. The
  // branch that matters: on a phone the Songbooks TAB hides the
  // dialogue (2026-12-14), so the three cases that broke the band's scroll,
  // its breakpoint and its landing flash are these instead.
  ['songbooks-ribbon-harness.js', 'Escape closes it with another window over it',
    s => s.replace("    for (var i = 0; i < over.length; i++) { if (over[i].id !== 'sfSongbooksModal') return; }\r\n", '')],
  ['songbooks-ribbon-harness.js', 'the list is drawn once, not on every open',
    s => s.replace("    document.addEventListener('keydown', _sfSbKey);\r\n    renderSongbooksList();",
                   "    document.addEventListener('keydown', _sfSbKey);")],
  ['songbooks-ribbon-harness.js', 'the dialogue scrolls, not its body',
    s => s.replace('    padding: 14px 18px 18px; overflow-y: auto; overscroll-behavior: contain;', '    padding: 14px 18px 18px;')],
  ['songbooks-ribbon-harness.js', 'the two jumps both land on the songbooks',
    s => s.replace("(which === 'orders' ? 'orders-col' : 'songs-col')", "'songs-col'")],
  ['songbooks-ribbon-harness.js', 'the pill counts only the songbooks',
    s => s.replace("    set('sfSongbooksJumpCount', (books || 0) + (orders || 0));",
                   "    set('sfSongbooksJumpCount', (books || 0));")],
  ['songbooks-ribbon-harness.js', 'an empty list is written as a grey zero',
    s => s.replace("if (el) el.textContent = n > 0 ? String(n) : '';", 'if (el) el.textContent = String(n);')],
  ['songbooks-ribbon-harness.js', 'the pill lands after Add Song',
    s => s.replace('<button class="lhc-pill-button" id="sfSongbooksJump"',
                   '<button class="lhc-pill-button" id="sfSongbooksJumpMoved"')],
  // .lhc-card declares no padding on a desktop, so a guessed inset
  // overhung it by 17px each side. Measured before the fix.
  ['songbooks-ribbon-harness.js', 'the band guesses the card its padding again',
    s => s.replace('      margin: 0 0 14px; padding: 11px 16px;',
                   '      margin: -18px -18px 14px; padding: 11px 18px;')],

  // Two columns, asked of the LIST's width. A viewport rule would still
  // say "wide" when the catalogue has become a 400px rail beside an open
  // song, and split the rail down the middle.
  ['songbooks-ribbon-harness.js', 'the split asks the window instead of the list',
    s => s.replace('  @container sfcatalogue (min-width: 1120px) {', '  @media (min-width: 1520px) {')],
  ['songbooks-ribbon-harness.js', 'the card stops being a container to ask',
    s => s.replace('  #songFinderView #sfSongListCard { container-type:inline-size;container-name:sfcatalogue; }\r\n', '')],
  ['songbooks-ribbon-harness.js', 'the two columns stop being even',
    s => s.replace('display:grid;grid-template-columns:1fr 1fr;column-gap:8px;align-items:start;',
                   'display:grid;grid-template-columns:1.4fr 1fr;column-gap:8px;align-items:start;')],
  ['songbooks-ribbon-harness.js', 'an A-Z letter is trapped in one column',
    s => s.replace('    #songFinderView #songListContainer > .song-atlas-section-header { grid-column:1 / -1; }\r\n', '')],
  // 307px of every item is monogram, actions, gaps and padding whatever
  // the width, so below ~1120 the song's name is what gives.
  ['songbooks-ribbon-harness.js', 'the columns split before a title fits in one',
    s => s.replace('@container sfcatalogue (min-width: 1120px)', '@container sfcatalogue (min-width: 820px)')],

  // Opening a roster cell on a phone. A PIC signed in on an iPhone and
  // found that nothing he did to a Live Streaming cell had any effect:
  // the cells answered dblclick alone, which iOS does not dependably
  // send, and the touch shim that existed was wired to scripture cells
  // only. Silent and total -- no error, no toast, and the PIC concludes
  // the system has locked them out.
  ['roster-touch-edit-harness.js', 'the touch shim goes back to scripture cells only',
    s => s.replace('        self._bindDoubleTap(td, onDouble);',
                   "        if (td.hasAttribute('data-ref')) self._bindDoubleTap(td, onDouble);")],
  ['roster-touch-edit-harness.js', 'nothing binds the second tap at all',
    s => s.replace('        self._bindDoubleTap(td, onDouble);', '')],
  ['roster-touch-edit-harness.js', 'two taps are never close enough together',
    s => s.replace('(now - self._tapTime) < 400', '(now - self._tapTime) < 0')],
  // Without this the second tap is a zoom and the editor opens under a
  // page that has just jumped.
  ['roster-touch-edit-harness.js', 'the zoom is left to happen over the editor',
    s => s.replace('          e.preventDefault();\r\n          self._tapCell = null;',
                   '          self._tapCell = null;')],
  // A PIC login does not re-render this table, so an action that
  // captured the mode would keep acting on whichever was in force at the
  // last render -- signing in would appear to do nothing.
  ['roster-touch-edit-harness.js', 'the cell captures PIC mode at bind time',
    s => s.replace('          : function() { if (STATE.picMode) self.editCell(td); };',
                   '          : (function(pm) { return function() { if (pm) self.editCell(td); }; })(STATE.picMode);')],
  ['roster-touch-edit-harness.js', 'the options button swallows the cell edit',
    s => s.replace("        if (e.target && e.target.closest && e.target.closest('.roster-cell-dropdown-icon')) return;\r\n", '')],
  // The toggle buttons are the whole interaction surface on that row;
  // a text editor behind them is a second, conflicting answer.
  ['roster-touch-edit-harness.js', 'the service-type row gets a text editor behind its toggles',
    s => s.replace('        if (isServiceTypeCell) return;', '        if (false) return;')],
  // 7px at 35% opacity is a smudge, not a control -- and it is the route
  // a PIC finds when the gesture does not occur to them.
  ['roster-touch-edit-harness.js', 'the cell menu shrinks back to a smudge',
    s => s.replace('        opacity: 0.55 !important; font-size: 10px !important;\r\n        padding: 5px 6px !important;',
                   '        opacity: 0.35 !important; font-size: 7px !important;')],
  ['roster-touch-edit-harness.js', 'nobody tells a PIC on a phone what the gesture is',
    s => s.replace('<div class="rmp-edit-hint pic-only" id="rmpEditHint">',
                   '<div class="rmp-edit-hint-gone pic-only" id="rmpEditHint">')],
  // Floors, not sizes. The sizes are taste and have moved once already;
  // what must not move is that each of these is something a thumb has to
  // find on a phone.
  // A share is somebody's only copy of what they went looking for, and
  // the url-only gate meant sharing selected chords did nothing at all.
  ['share-target-harness.js', 'a share of selected text is ignored again',
    s => s.replace("    if ((window.__SHARE_INBOX_URL && window.__SHARE_INBOX_URL.trim()) ||\r\n        (window.__SHARE_INBOX_TEXT && window.__SHARE_INBOX_TEXT.trim())) {",
                   '    if (window.__SHARE_INBOX_URL && window.__SHARE_INBOX_URL.trim()) {')],
  // The manifest checks are not mutated: this tool rewrites Index.html
  // and nothing else, so a case aimed at public/manifest.json would be a
  // guaranteed false pass -- the same trap the header of this file
  // records for the app/api harnesses.
  // Nothing is written until Save Lyrics; seeding must not become
  // overwriting.
  ['share-target-harness.js', 'shared words overwrite the song instead of opening in the editor',
    s => s.replace("    var stored = given ? String(seed) : (s.customLyrics || s.lyrics || '');",
                   "    var stored = s.customLyrics || s.lyrics || '';")],
  ['share-target-harness.js', 'the reader stops noting which song it shows',
    s => s.replace('    _sbmNoteLastSong(sid);\r\n', '')],
  // The book loads asynchronously; a fixed delay attaches to nothing on
  // a slow connection and says it worked.
  ['share-target-harness.js', 'attaching guesses a delay instead of waiting',
    s => s.replace('    var waited = 0;\r\n    var tick = setInterval(function() {',
                   '    var waited = 0;\r\n    var tick = setTimeout(function() {')],
  ['share-target-harness.js', 'a shared link stops going through the one save path',
    s => s.replace('          _sbAddLinkToSong(ref.sid, url);',
                   '          (song.sbLinks = song.sbLinks || []).push({ url: url });')],
  // Both of these were found by running the flow, not by reading it.
  ['share-target-harness.js', "the book key is passed whole to an opener that wants it bare",
    s => s.replace("      openSongbookStandalone(String(ref.book).replace(/^sb-/, ''));",
                   '      openSongbookStandalone(ref.book);')],
  ['share-target-harness.js', 'the wait is shorter than a cold open takes',
    s => s.replace('if (waited < 25000) return;', 'if (waited < 8000) return;')],
  ['share-target-harness.js', 'shared words are diverted to the choir parts editor',
    s => s.replace("    if (!(seed && String(seed).trim()) &&\r\n        (typeof _sbChoirView === 'function') && _sbChoirView(s) === 'choir') {",
                   "    if ((typeof _sbChoirView === 'function') && _sbChoirView(s) === 'choir') {")],

  ['roster-touch-edit-harness.js', 'the appbar menu shrinks past a thumb',
    s => s.replace('        width: 28px; height: 28px; border-radius: 9px; color: #fff; font-size: 12px;',
                   '        width: 22px; height: 22px; border-radius: 9px; color: #fff; font-size: 12px;')],
  ['roster-touch-edit-harness.js', 'the month arrows shrink past a thumb',
    s => s.replace('        height: 34px; border-radius: 10px; color: #087b63; font-size: 15px;',
                   '        height: 26px; border-radius: 10px; color: #087b63; font-size: 15px;')],
  ['roster-touch-edit-harness.js', 'the view tabs shrink past a thumb',
    s => s.replace('        min-height: 30px; border-radius: 10px; font-size: 10px; font-weight: 800; color: #456158;',
                   '        min-height: 24px; border-radius: 10px; font-size: 10px; font-weight: 800; color: #456158;')],
  // 14px tall is below anything anyone can aim at, and it is the control
  // that sends a whole service to the team.
  // 104 of the 124 "..." icons on the live roster had nothing behind
  // them, because the guard asked whether the cell had an icon rather
  // than whether the icon was wired -- and the table's own markup gives
  // every role cell one already.
  ['roster-touch-edit-harness.js', 'the guard goes back to skipping an icon that exists',
    s => s.replace('        if (!iconBtn._ddBound) {', '        if (!iconBtn._ddBound && false) {')],
  ['roster-touch-edit-harness.js', 'only cells with no icon get a working one',
    s => s.replace("        var iconBtn = td.querySelector('.roster-cell-dropdown-icon');\r\n        if (!iconBtn) {",
                   "        var iconBtn = null;\r\n        if (!td.querySelector('.roster-cell-dropdown-icon')) {")],
  ['roster-touch-edit-harness.js', 'a span icon is left without a button\'s semantics',
    s => s.replace("            iconBtn.setAttribute('role', 'button');\r\n            iconBtn.setAttribute('tabindex', '0');\r\n", '')],
  ['roster-touch-edit-harness.js', 'the WhatsApp button goes back to 14px',
    s => s.replace('      .roster-share-btn { padding: 5px 9px !important; font-size: 8px !important; }',
                   '      .roster-share-btn { padding: 2px 6px !important; font-size: 8px !important; }')],

  // Showing one part at a time. Each of these leaves a page that still
  // looks like a score, which is the whole reason the checks exist.
  ['voice-lines-harness.js', 'a unison line is filtered away with the other parts',
    s => s.replace("        mine = (k === 'both' || k === 'all' || k === want);",
                   '        mine = (k === want);')],
  ['voice-lines-harness.js', "the chosen part's rests are dropped with everyone else's",
    s => s.replace("        if (p == null) p = ln.getAttribute('data-rest-part');\r\n", '')],
  ['voice-lines-harness.js', 'the filter never puts the other parts back',
    s => s.replace("      ln.classList.toggle('vl-ln--off', !mine);",
                   "      if (!mine) ln.classList.add('vl-ln--off');")],
  ['voice-lines-harness.js', 'the part name is matched raw, spaces and all',
    s => s.replace('    var want = V.partKey(part);\r\n    var all = !want',
                   "    var want = String(part == null ? '' : part);\r\n    var all = !want")],
  ['voice-lines-harness.js', 'a filtered-out line keeps its height',
    s => s.replace('  .vl-ln--off { display: none !important; }',
                   '  .vl-ln--off { visibility: hidden !important; }')],
  ['voice-lines-harness.js', 'the part label goes back to four pixels on a phone',
    s => s.replace('text-overflow: ellipsis; font-size: 11px; letter-spacing: 0.5px; text-transform: uppercase; font-weight: 800; color: #64748b; background: #eef1f6;',
                   'text-overflow: ellipsis; font-size: 9.5px; letter-spacing: 0.5px; text-transform: uppercase; font-weight: 800; color: #64748b; background: #eef1f6;')],
  ['voice-lines-harness.js', 'the label box and the chord spacer disagree',
    s => s.replace('.vl-who { flex: 0 0 84px; width: 84px;', '.vl-who { flex: 0 0 84px; width: 74px;')],

  ['chord-alignment-harness.js', 'one lyric-line colour disagrees again',
    s => s.replace('#songbookLiveModal .wo-lyrics-lyric-line{color:#000000!important',
                   '#songbookLiveModal .wo-lyrics-lyric-line{color:#334155!important')],
  ['chord-alignment-harness.js', 'the lyric line gets a proportional font',
    s => s.replace(/(#songbookLiveModal \.sb-page-lyrics:has\(\.wo-lyrics-chord-line\) \.wo-lyrics-lyric-line \{\s*font-family: )[^;]+/,
                   '$1Arial, sans-serif')],
  // Both rules at once, because either one alone keeps the other standing.
  //
  // This case exists because the harness once answered it wrongly. It scanned
  // the whole file rather than the <style> blocks, so a line of JavaScript --
  // classList.contains('wo-lyrics-chord-line') && ...contains('wo-lyrics-
  // lyric-line') -- counted as a rule naming both classes. With both real
  // rules gone it still announced "1 found" and went red on a different
  // check. Caught, but pointing at the wrong thing.
  //
  // Two anchors worth keeping in mind here, both learned by getting them
  // wrong: the replacement must not CONTAIN the class name, since matching is
  // by substring ('.wo-lyrics-lyric-line-gone' still counts as a hit); and the
  // pattern must match the RAW source, which separates these two selectors
  // with ',\r\n    ', not the ', ' the harness prints after normalising.
  ['chord-alignment-harness.js', 'nothing binds the two lines to one font any more',
    s => s.replace(/(:has\(\.wo-lyrics-chord-line\)\s+)\.wo-lyrics-lyric-line(\s*\{)/g,
                   '$1.wo-lyrics-NOPE$2')
          .replace(/(\.wo-lyrics-chord-line,\s*#songbookLiveModal\s+)\.wo-lyrics-lyric-line(\s*\{)/g,
                   '$1.wo-lyrics-NOPE$2')
          // the reading view's own grid, on every screen but the upright phone
          .replace(/(\.wo-lyrics-chord-line,\s*#sbmRoot :is\(#sbmLyrics, \.sbm-card--follow > \.sbm-lyrics\):not\(\.sbm-lyrics--nochords\)\s+)\.wo-lyrics-lyric-line(\s*\{)/g,
                   '$1.wo-lyrics-NOPE$2')],

  ['blank-slide-harness.js', 'the write boundary stops pruning',
    s => s.replace('slides:         _prunedSlides(item.slides),', 'slides:         item.slides || [],')],
  ['blank-slide-harness.js', 'a header-only slide is wrongly dropped',
    s => s.replace("           !String(header == null ? '' : header).trim() &&", '')],

  ['readings-roster-harness.js', 'the window filter is removed from getRange',
    s => s.replace(WINDOW_FILTER, '          if (!iso) return;')],
  // The window filter now compares the DATE part, because an evening key
  // carries a suffix. Comparing the whole key again drops the Watchnight
  // from any window that ends on the 31st.
  // The readings layer reads a year at a time, and PostgREST stops at 1000
  // rows without saying so. Stopping after the first page is exactly the
  // bug: 2026 is 1299 rows, so the tail of the year silently vanishes.
  ['readings-roster-harness.js', 'a year is read only as far as the first page',
    s => s.replace('            return rows.length < 1000 ? out : page(from + 1000);',
                   '            return out;')],
  // Paging without an order: two pages of an unordered result can repeat a
  // row and miss another, which reads as data that is merely odd.
  ['readings-roster-harness.js', 'paged reads stop being ordered',
    s => s.replace("build().order('id').range(from, from + 999)",
                   'build().range(from, from + 999)')],
  ['readings-roster-harness.js', 'the window filter compares the whole key again',
    s => s.replace(WINDOW_FILTER, WHOLE_KEY_FILTER)],
  ['readings-roster-harness.js', 'a reading write stops logging the change',
    s => s.replace("          return Promise.resolve(sb.from('roster_changes').insert({",
                   '          return Promise.resolve({}).then(function(){ return ({')],

  ['guest-status-harness.js', 'Guest drops out of the skip list',
    s => s.replace('inactive: 1, suspended: 1, guest: 1 }', 'inactive: 1, suspended: 1 }')],
  ['guest-status-harness.js', 'Auto-Suggest stops consulting the exclusion',
    s => s.replace('if (isAutoSuggestExcluded(name, STATE.rosterYear, STATE.rosterMonth)) return false;', '')],

  ['addressed-name-harness.js', 'Bro is applied to every role, not just preaching',
    s => s.replace("    if (roleId !== 'preacher') return value;", '')],
  ['addressed-name-harness.js', 'the share stops applying the form of address',
    s => s.replace("if (typeof window.LHC_addressedName === 'function') v = window.LHC_addressedName(roleId, v);", '')],

  ['song-save-local-harness.js', 'the merge rebuilds instead of carrying fields forward',
    s => s.replace('    Object.keys(prev).forEach(function(k) { merged[k] = prev[k]; });', '')],
  ['song-save-local-harness.js', 'the save stops applying the local merge',
    s => s.replace('if (_applySavedSongLocally(songData)) {', 'if (false) {')],
  ['song-save-local-harness.js', 'the reload goes back to wiping the catalogue',
    s => s.replace('renderSongs(_wasShowing);', 'renderSongs(false);')],

  // The reason the multi-page harness exists. Four pages upload in parallel;
  // collecting the URLs as they arrive rather than by index scrambles the
  // page order, and the model stitches them in whatever order it is handed.
  // The song reads almost right, which is why only a test finds it.
  ['multipage-scan-harness.js', 'page urls are collected as they arrive, not by page',
    s => s.replace('  var urls = new Array(pages.length);', '  var urls = [];')
          .replace('      urls[i] = res.url;', '      urls.push(res.url);')],
  ['multipage-scan-harness.js', 'the page cap stops being applied',
    s => s.replace('  var taken = picked.slice(0, Math.max(0, room));', '  var taken = picked;')],
  ['multipage-scan-harness.js', 'the sheet-music mode never reaches the request',
    s => s.replace('        mode: mode,', '')],
  ['multipage-scan-harness.js', 'only the first page is kept as a document',
    s => s.replace('    _scanUrls.forEach(function(u, i) {', '    [_scanUrls[0]].forEach(function(u, i) {')],
  ['multipage-scan-harness.js', 'sheet music is reported as a chord scan that found nothing',
    s => s.replace("  var _docMode = d.__scanMode === 'document';", '  var _docMode = false;')],
  // Without the guard a triple tap uploaded every page three times and read
  // the sheet three times -- measured, not guessed.
  ['multipage-scan-harness.js', 'a double tap buys a second scan',
    s => s.replace('  if (_asScanning || !_asPages.length) return;', '  if (!_asPages.length) return;')],
  // Three functions now clean up after a failed upload, and the line is
  // identical in each. A bare replace hits whichever comes first in the file,
  // which is lpHandleDocFile -- not the one any of these tests exercise. That
  // is how the first version of this case reported MISS against correct code.
  ['multipage-scan-harness.js', 'a failed scan leaves its uploads in the bucket',
    s => s.replace('goes back for -- and a four page scan leaves four pieces of it.' + CLEANUP,
                   'goes back for -- and a four page scan leaves four pieces of it.')],
  ['multipage-scan-harness.js', 'a failed attach to an existing song leaves its uploads',
    s => s.replace('// Nothing will reference these -- the attach never happened.' + CLEANUP,
                   '// Nothing will reference these -- the attach never happened.')],
  // The downscale/upload chain was restructured when PDFs arrived: every page
  // is now shrunk AND the set weighed before one byte goes up, so this case
  // went stale -- it applied to nothing, and reported neither catch nor miss.
  // A stale case is worse than a missing one: the count still says 1000.
  ['multipage-scan-harness.js', 'full-size photographs are uploaded unshrunk',
    s => s.replace('Promise.all(pages.map(function(f) { return _asDownscale(f); })).then(function(smalls) {',
                   'Promise.all(pages.map(function(f) { return Promise.resolve(f); })).then(function(smalls) {')],

  // ---- a PDF in the scan tray -------------------------------------------
  // Each of these is a shape the tray had before PDFs were handled, and each
  // one looks like working software from the outside.

  // The original fault: a PDF blob in an <img> draws the broken-image icon,
  // so the only sign the file had been taken was a torn page.
  ['multipage-scan-harness.js', 'a PDF is given a blob <img> it cannot draw',
    s => s.replace("    _asThumbs.push((pdf || docx) ? '' : URL.createObjectURL(f));",
                   '    _asThumbs.push(URL.createObjectURL(f));')],

  // One PDF is one file and several pages. Counting files says "Read this
  // page" over a three page hymn, and nobody finds out until the scan.
  ['multipage-scan-harness.js', 'pages are counted as files',
    s => s.replace('    return n + ((m && m.pages) || 1);', '    return n + 1;')],

  // Without the ceiling a 300 page hymnal goes to the model, which answers
  // confidently with one wrong song.
  ['multipage-scan-harness.js', 'a hymnal-sized PDF is read as one song',
    s => s.replace('    if (pages > AS_MAX_PDF_PAGES_FILE) {', '    if (false) {')],

  // ---- a PDF over twelve pages, and files put in order (2026-12-15) ------
  ['multipage-scan-harness.js', 'a 19 page PDF is turned away again',
    s => s.replace('    if (pages > AS_MAX_PDF_PAGES_FILE) {', '    if (pages > AS_MAX_PDF_PAGES) {')],
  ['multipage-scan-harness.js', 'a long PDF is given to the AI after all',
    s => s.replace("      if (isLong && (mode !== 'document' || _asIsLong(u))) continue;\r\n", '')],
  ['multipage-scan-harness.js', 'as sheet music the long PDF is sent too',
    s => s.replace("      if (isLong && (mode !== 'document' || _asIsLong(u))) continue;",
                   "      if (isLong && (mode !== 'document')) continue;")],
  ['multipage-scan-harness.js', 'a long chord scan asks the model to transcribe',
    s => s.replace("    if (isLong) body.mode = 'document';", '')],
  ['multipage-scan-harness.js', 'a long chord scan goes with files it cannot read',
    s => s.replace("  if (st.pending || mode !== 'chords') return st;", '  return st;')],
  ['multipage-scan-harness.js', 'Read is on before the PDF is open',
    s => s.replace('    go.disabled = !!(st.pending || st.problem);', '    go.disabled = false;')],
  ['multipage-scan-harness.js', 'a PDF pdf.js never opens keeps Read off for good',
    s => s.replace("    if (w >= 0 && !_asMeta[w]) { _asMeta[w] = { pdf: true, slow: true }; _asRenderTray(); }", '')],
  ['multipage-scan-harness.js', 'a press before the PDF is open is sent anyway',
    s => s.replace('  if (longSt.pending) {', '  if (false) {')],
  ['multipage-scan-harness.js', 'a press on a scan that cannot be read is sent anyway',
    s => s.replace('  if (longSt.problem) {', '  if (false) {')],
  ['multipage-scan-harness.js', 'a long PDF is never marked read',
    s => s.replace('      if (k >= 0 && _asMeta[k]) { _asMeta[k].read = true; _asRenderTray(); }', '')],
  ['multipage-scan-harness.js', 'the long PDF\u2019s chords are taken from the filing answer',
    s => s.replace("      if (mode === 'chords') {\r\n        out.body.lyrics = null;",
                   "      if (false) {\r\n        out.body.lyrics = null;")],
  ['multipage-scan-harness.js', 'sheet music nothing may read fails instead of being kept',
    s => s.replace("      if (isLong && mode === 'document') return { ok: true, body: { confidence: 'low', __noRead: true } };", '')],
  ['multipage-scan-harness.js', 'the tray never says how a long PDF is read',
    s => s.replace('    note.hidden = !said;', '    note.hidden = true;')],
  ['multipage-scan-harness.js', 'a scan that cannot go is not shown as a warning',
    s => s.replace("    note.classList.toggle('is-warn', !!st.problem);", "    note.classList.toggle('is-warn', false);")],
  ['multipage-scan-harness.js', 'the form offers an AI reading that is not there',
    s => s.replace("btn('exact', 'The file') + (_asmReadings.ai ? btn('ai', 'AI') : '')",
                   "btn('exact', 'The file') + btn('ai', 'AI')")],
  ['multipage-scan-harness.js', 'pressing AI with no AI reading empties the words',
    s => s.replace("  if (!_asmReadings.ai && want === 'ai') return;", '')],
  ['multipage-scan-harness.js', 'sheet music nothing read says its title was read',
    s => s.replace('      + (d.__noRead', '      + (false')],
  ['multipage-scan-harness.js', 'the files have no arrows',
    s => s.replace('      var mv = last > 0', '      var mv = false')],
  ['multipage-scan-harness.js', 'the first file offers to move earlier',
    s => s.replace("(i === 0 ? ' disabled' : '')", "''")],
  ['multipage-scan-harness.js', 'a move swaps the files but not their pictures',
    s => s.replace('  [_asPages, _asThumbs, _asMeta].forEach(function(a) {', '  [_asPages, _asMeta].forEach(function(a) {')],
  ['multipage-scan-harness.js', 'a move past either end is made anyway',
    s => s.replace('  if (_asScanning || i < 0 || j < 0 || i >= _asPages.length || j >= _asPages.length) return;',
                   '  if (_asScanning || i < 0 || i >= _asPages.length) return;')],
  ['multipage-scan-harness.js', 'the focus is dropped after a move',
    s => s.replace('  if (b && b.focus) b.focus();\r\n};', '};')],
  ['multipage-scan-harness.js', 'the tray never says to use the arrows',
    s => s.replace("    if (_asPages.length > 1) sub.textContent += ' Use the arrows to put the files in order.';", '')],

  // The budget, refused in the browser. Without it the upload goes up and
  // the server answers with a byte count nobody can act on.
  ['multipage-scan-harness.js', 'oversized pages are uploaded anyway',
    s => s.replace('    if (total > AS_MAX_UPLOAD_BYTES) {', '    if (false) {')],

  // Too big is not a failed read: it is a set that needs one page taking
  // out. Emptying the tray means picking all four again.
  ['multipage-scan-harness.js', 'an oversized set empties the tray',
    s => s.replace('    if (err && err.__asKeepPages) {', '    if (false) {')],

  // The count at 200ms and the picture whenever it is ready. Losing the
  // second stage leaves a tile that never shows the page.
  ['multipage-scan-harness.js', 'the PDF thumbnail never arrives',
    s => s.replace('    return _asPdfThumb(pdf);  // the picture, which takes seconds',
                   '    return null;')],
  // The route's own checks are not mutated here: this tool swaps Index.html
  // only, and multipage-scan-harness reads route.ts straight off disk. Those
  // assertions still bite on a real change to the route -- they were proved
  // by hand against a route with the storage check narrowed to page 1 -- but
  // they are not exercised automatically. Worth knowing before trusting a
  // green run to cover the route.

  ['multipage-scan-harness.js', 'pages attached to an existing song lose their order',
    s => s.replace('      infos[i] = info;          // by index, so the pages keep their order',
                   '      infos.push(info);')],
  ['multipage-scan-harness.js', 'page numbering restarts instead of carrying on',
    s => s.replace("', p' + (had + i + 1)", "', p' + (i + 1)")],
  // `_lpAttachDocs(infos, song);` appears identically in lpHandleDocFile and
  // in _asAttachPagesToSong, and lpHandleDocFile comes first in the file. A
  // bare replace therefore mutated the upload path while claiming to test the
  // camera path -- reported MISS against entirely correct code. Each is
  // anchored on the line above it, and both paths now have their own test.
  ['multipage-scan-harness.js', 'each attached page gets its own write',
    s => s.replace('    _asClearPages();\r\n    _lpAttachDocs(infos, song);',
                   '    _asClearPages();\r\n    infos.forEach(function(x) { _lpAttachDocs([x], song); });')],
  ['multipage-scan-harness.js', 'each uploaded document gets its own write',
    s => s.replace('  })).then(function() {\r\n    _lpAttachDocs(infos, song);',
                   '  })).then(function() {\r\n    infos.forEach(function(x) { _lpAttachDocs([x], song); });')],
  ['multipage-scan-harness.js', 'uploaded documents lose the order they were picked in',
    s => s.replace('      info.name = f.name;\r\n      infos[i] = info;', '      info.name = f.name;\r\n      infos.push(info);')],
  ['multipage-scan-harness.js', 'an abandoned scan deletes without checking the library',
    s => s.replace('      if (inUse.indexOf(name) !== -1 || inUse.indexOf(encodeURIComponent(name)) !== -1) return;', '')],

  // ---- the harnesses that had never been proved to fail -----------------
  //
  // Seventeen of the twenty-six in `npm run check` had no case here at all,
  // while this one harness had fifteen. A harness nobody has broken on
  // purpose is a harness nobody knows the strength of, and two of the ones
  // that WERE checked turned out to be reporting the wrong thing.
  //
  // Every anchor below was confirmed to appear exactly once before being
  // used -- the duplicated-line problem above cost two false MISS reports.

  ['emoji-font-harness.js', 'a page with no icons still asks for the emoji font',
    s => s.replace("if (!found || !found.length) return '';", 'if (false) return \'\';')],
  ['emoji-font-harness.js', 'the stylesheet stops naming the characters it needs',
    s => s.replace('encodeURIComponent(glyphs)', "''")],

  ['render-failure-message-harness.js', 'running out of credits reads as an unknown error',
    s => s.replace('/credit|quota|CREDITS_EXCEEDED/i.test(msg)', '/__never_matches__/i.test(msg)')],

  ['share-empty-card-harness.js', 'an empty service card counts as filled',
    s => s.replace('return isNaN(n) ? 1 : n;', 'return 1;')],

  ['duty-count-dedupe-harness.js', 'the dedupe key stops normalising the service date',
    s => s.replace("row.role_id + '|' + _normSvcDate(row.service_date)", "row.role_id + '|' + row.service_date")],

  ['year-pagination-harness.js', 'the read stops after the first thousand rows',
    s => s.replace('rows.length < 1000 ? SBQ_ROSTER._oneRowPerCell(out) : page(from + 1000)',
                   'SBQ_ROSTER._oneRowPerCell(out)')],

  ['subscribe-empty-warning-harness.js', 'an empty calendar stops warning anybody',
    s => s.replace('if ((body.match(/BEGIN:VEVENT/g) || []).length) return;', 'return;')],

  // sbIsChordLine is declared TWICE in Index.html, in two scopes, and the two
  // use different rules -- 0.55 of the words in one, 0.6 plus a prose-word
  // veto in the other. paste-fidelity deliberately extracts the LAST one,
  // which is the paste path. The first version of this case mutated the
  // other twin and reported MISS against a harness that was working
  // perfectly. Mutate the one the harness actually reads.
  ['paste-fidelity-harness.js', 'a lyric line with prose in it counts as chords',
    s => s.replace('return (chordCount / tokens.length >= 0.6) && !hasProseWord && tokens.length >= 1;',
                   'return (chordCount / tokens.length >= 0.6) && tokens.length >= 1;')],
  ['paste-fidelity-harness.js', 'the chord-density threshold is dropped altogether',
    s => s.replace('return (chordCount / tokens.length >= 0.6) && !hasProseWord && tokens.length >= 1;',
                   'return chordCount > 0 && !hasProseWord && tokens.length >= 1;')],

  ['order-save-contract.js', 'an explicit isNewOrder flag stops creating the row',
    s => s.replace('var _isNewOrder = !payload.id || payload.isNewOrder === true;',
                   'var _isNewOrder = !payload.id;')],

  ['group-duty-credit-harness.js', 'the app forgets that "all teachers" is a group',
    s => s.replace("var ROSTER_GROUP_LABELS = { 'all teachers': 'sundayschool' };",
                   'var ROSTER_GROUP_LABELS = {};')],

  ['bg-repin-harness.js', 'backgrounds are re-pinned to the slides that went away',
    s => s.replace('      if (ni >= 0) rebuilt[ni] = e.bg;',
                   '      rebuilt[ni] = e.bg;')],

  ['section-undo-harness.js', 'removing a section stops offering Undo',
    s => s.replace("    showToast('Section' + sectionTitle + ' removed', 'info', {",
                   "    showToast('Section' + sectionTitle + ' removed', 'info'); if (false) ({")],

  ['local-card-render-harness.js', 'the off-screen render stage is left in the document',
    s => s.replace('              stage.remove();', '              ;')],

  // Naming the pages buys nothing if the name is cut before the eye reaches
  // it. Truncating from the end removed the page number from every page of
  // every sheet -- three identical rows to choose between.
  ['multipage-scan-harness.js', 'document labels are cut from the end again',
    s => s.replace("  return str.slice(0, max - tail - 1) + '…' + str.slice(-tail);",
                   "  return str.slice(0, max) + '…';")],
  ['multipage-scan-harness.js', 'the document picker stops using the helper',
    s => s.replace('          label = window._docLabel(_stored);',
                   "          label = _stored.length > 30 ? _stored.substring(0, 30) + '...' : _stored;")],

  // Both reported from a phone. Neither was in code written for the scan --
  // they were in an older preview modal the new flow leads into.
  ['multipage-scan-harness.js', 'the attachment preview opens behind the form again',
    s => s.replace('<div id="previewModal" class="modal-overlay" style="z-index:10050;">',
                   '<div id="previewModal" class="modal-overlay">')],
  ['multipage-scan-harness.js', 'a photographed page goes back into the iframe',
    s => s.replace('  var isImage = /\\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)(\\?|#|$)/i.test(url);',
                   '  var isImage = false;')],

  ['multipage-scan-harness.js', 'a page removed before saving is left in the bucket',
    s => s.replace('    if (held.indexOf(name) !== -1 || held.indexOf(encodeURIComponent(name)) !== -1) return;',
                   '    return;')],
  ['multipage-scan-harness.js', 'saving deletes the pages the song actually kept',
    s => s.replace('    if (held.indexOf(name) !== -1 || held.indexOf(encodeURIComponent(name)) !== -1) return;',
                   '    if (false) return;')],

  // The transposer is handed every line, chord row or not. Without the
  // chord-line test it rewrites the words: "A mighty fortress is our God"
  // becomes "G mighty fortress is our God", saved, in the song's own lyrics.
  ['suggested-chord-key-harness.js', 'the words get transposed along with the chords',
    s => s.replace("    if (!(typeof isChordLineGlobal === 'function' && isChordLineGlobal(line))) return line;", '')],
  // Replacing chord text in place moves every chord after one that changed
  // width: C becomes Bb and the rest of the row slides a column right,
  // while the words underneath stay exactly where they were.
  ['suggested-chord-key-harness.js', 'chords drift off their column when one gets wider',
    s => s.replace('    if (out.length > 0 && col <= out.length) col = out.length + 1;'+String.fromCharCode(13,10)+"    out += new Array(col - out.length + 1).join(' ') + moved;",
                   "    out += (out.length ? ' ' : '') + moved;")],
  ['suggested-chord-key-harness.js', 'the long way round between keys',
    s => s.replace('  return d > 6 ? d - 12 : d;', '  return d;')],
  ['suggested-chord-key-harness.js', 'a flat key is spelled with sharps again',
    s => s.replace('  if (!m || !FLAT_KEY_ROOTS[m[1]]) return line;', '  return line;')],
  ['suggested-chord-key-harness.js', 'chords read off a sheet are offered for moving too',
    s => s.replace('_asmSuggestedFromKey = d.chordsSuggested ? (d.key || null) : null;',
                   '_asmSuggestedFromKey = d.key || null;')],

  ['lyric-line-class-harness.js', 'page-break markers count as lyric lines again',
    s => s.replace("return !!c && (c.contains('sb-a4-marker') || c.contains('sb-a4-guide') ||",
                   'return false && (c.contains(\'sb-a4-marker\') || c.contains(\'sb-a4-guide\') ||')],

  // scan-field-contract could not be mutated at all until it was taught to
  // take a file argument: it read the real Index.html whatever it was handed,
  // so anything aimed at it was a guaranteed false pass.
  ['scan-field-contract.js', 'the edit form sets the key by assignment again',
    s => s.replace("_asmSetKeyField(song.key, 'editSongKey')", "$('editSongKey').value = song.key")],
  ['scan-field-contract.js', 'the save stops falling back to the key it opened with',
    s => s.replace("key: $('editSongKey').value || _asmEditingKey", "key: $('editSongKey').value")],

  ['order-delete-cleanup-harness.js', 'deleting an order leaves its projection settings',
    s => s.replace("from('projection_settings').delete().eq('owner_id', id)",
                   "from('projection_settings').select('owner_id').eq('owner_id', id)")],

  ['memories-harness.js', 'notes inside folders stop being read',
    s => s.replace('      Object.keys(d.folders || {}).forEach(function(fid) {', '      [].forEach(function(fid) {')],

  // Song usage. The sidebar counted songbook membership as worship usage AND
  // counted it twice, so four songs nobody had ever sung led the Trending
  // list. Each case below is one half of that bug put back.
  ['song-usage-stats-harness.js', 'songbook membership is added back into the order count',
    s => s.replace('    e.orderCount = e.orders.length;',
                   '    e.orderCount = e.orders.length + e.songbooks.length;')],
  ['song-usage-stats-harness.js', 'a songbook pseudo-order counts as a worship service',
    s => s.replace(SKIP_PSEUDO, '    if (false) return;')],
  ['song-usage-stats-harness.js', 'one order counts twice if the song is in it twice',
    s => s.replace(SKIP_SEEN, '    if (false) return;')],
  // The subtle one. Every song with no order is filtered out before the sort,
  // so adding the two counts together leaves most orderings untouched -- it
  // takes a song that IS in an order and in enough songbooks to overtake one
  // with more orders. The harness needed a fixture built for exactly that.
  ['song-usage-stats-harness.js', 'songbooks are allowed to outrank services',
    s => s.replace(ORDER_CMP,
                   '      return ((b.orderCount + b.songbookCount) - (a.orderCount + a.songbookCount))')],

  // Deleting a songbook must take its standalone_<id> pseudo-order with it,
  // and must delete the songbook FIRST -- the other order would leave a
  // songbook whose annotations had already been thrown away.
  ['songbook-delete-cleanup-harness.js', 'deleting a songbook leaves its stored work behind',
    s => s.replace(SB_CLEANUP_HEAD, '      return Promise.resolve().then(function(e) {')],
  ['songbook-delete-cleanup-harness.js', 'a failed cleanup is reported as a failed delete',
    s => s.replace(SB_CLEANUP_ALL, "      return SBQ.deleteOrder('standalone_' + id);")],

  // The Liturgy page. Auto-Fill saved into lectionary_readings, a text cache
  // nothing reads back, so the references vanished on the next load; and two
  // of the five sections never lit up at all.
  ['liturgy-nav-readings-harness.js', 'Auto-Fill saves to the cache nothing reads',
    s => s.replace(SET_REF, SAVE_SLOT)],
  // The sharper one: the roster write is still THERE, so a textual check is
  // satisfied, but the dead store is written beside it again.
  ['liturgy-nav-readings-harness.js', 'the dead store is written alongside the roster',
    s => s.replace(SET_REF, SAVE_SLOT + '\r\n' + SET_REF)],
  ['liturgy-nav-readings-harness.js', 'a reading is filed under the wrong slot',
    s => s.replace(SET_REF,
                   '        return SBQ_READINGS.setReference(dateStr, 3 - entry.idx, canonical);')],
  ['liturgy-nav-readings-harness.js', 'the section nav goes dark again',
    s => s.replace(
      "      btn.classList.toggle('active', !!key && btn.getAttribute('data-libfilter') === key);",
      "      btn.classList.remove('active');")],
  // The strip and the sidebar are lit by ONE selector. Drop the shared class
  // from the strip and only the sidebar highlights -- invisible on desktop,
  // where the strip is hidden, and the only place it shows is a phone.
  ['liturgy-nav-readings-harness.js', 'the mobile strip stops sharing the sidebar class',
    s => { const i = s.indexOf(STRIP_BTN); const j = s.indexOf(STRIP_BTN, i + 1);
           return j < 0 ? s : s.slice(0, j) + STRIP_BTN.replace('lit-nav-occ-btn', 'lit-strip-btn') + s.slice(j + STRIP_BTN.length); }],

  // Importing a lectionary writes many roster rows from one upload, so what
  // it does on a disagreement is the whole safety story. The comparison has
  // to thread between two quiet failures, and both are mutated here.
  ['lectionary-import-harness.js', 'a clash is treated as an empty slot and overwrites',
    s => s.replace("    return { kind: 'clash', current: cur, incoming: next };",
                   "    return { kind: 'empty', current: '', incoming: next };")],
  // Too fussy: an en dash or a missing space reads as a conflict, so a real
  // year of readings arrives as fifty false alarms and people click through.
  ['lectionary-import-harness.js', 'punctuation counts as a different reading',
    s => s.replace(NORM_LINE, '    var norm = function(s) { return s; };')],
  // Too loose: only the book name is compared, so a different chapter passes
  // as already-saved and the genuine disagreement is never shown at all.
  ['lectionary-import-harness.js', 'a different chapter passes as the same reading',
    s => s.replace(NORM_LINE, LOOSE_LINE)],
  ['lectionary-import-harness.js', 'the review stops showing what it would replace',
    s => s.replace("    return { kind: 'clash', current: cur, incoming: next };",
                   "    return { kind: 'clash', current: '', incoming: next };")],
  ['lectionary-import-harness.js', 'every slot is compared against the first reading',
    s => s.replace('[SBQ_READINGS.SLOTS[slotIdx].role]', '[SBQ_READINGS.SLOTS[0].role]')],
  ['lectionary-import-harness.js', 'the source is recorded even when nothing saved',
    s => s.replace('    if (saved > 0) SBQ_LECT_SOURCES.save(rec)', '    SBQ_LECT_SOURCES.save(rec)')],
  // Local time moves the day west of Greenwich, so 1 Nov prints as 31 Oct.
  // The range the import checks for clashes over. Built from the array's
  // first and last entry instead of its smallest and largest date, it
  // matches nothing the moment the entries arrive unsorted -- every slot
  // then reads as empty and the conflict check is off with no sign of it.
  ['lectionary-import-harness.js', 'the clash lookup trusts the array order',
    s => s.replace(SORTED_RANGE, POSITIONAL_RANGE)],
  ['lectionary-import-harness.js', 'review dates are built in local time',
    s => s.replace('new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]))', 'new Date(+p[0], +p[1] - 1, +p[2])')],

  // Resetting a service back to what the lectionary said. The destructive
  // one is first: a slot the document left blank is not the document saying
  // there is no reading, so it must never clear one added by hand.
  ['lectionary-import-harness.js', 'a reset clears readings the document never mentioned',
    s => s.replace(PLAN_LINE, PLAN_CLEARS_BLANK)],
  ['lectionary-import-harness.js', 'a reset rewrites slots that already match',
    s => s.replace(PLAN_LINE, PLAN_REWRITES_ALL)],
  ['lectionary-import-harness.js', 'the reset never finds anything to do',
    s => s.replace(PLAN_LINE, PLAN_NEVER_FIRES)],
  // The button and the reset agree only by reading the same function.
  ['lectionary-import-harness.js', 'the reset button stops asking the shared plan',
    s => s.replace('      if (!_lectResetPlan(iso, found.slots).length) return;',
                   '      if (!found.slots) return;')],
  ['lectionary-import-harness.js', 'the reset stops asking before it overwrites',
    s => s.replace(RESET_ASK, '      var ask = Promise.resolve(true);')],
  // Building the snapshot is not the same as handing it over: drop this one
  // line and every future reset has nothing to go back to.
  ['lectionary-import-harness.js', 'the import stops recording what the document said',
    s => s.replace('      readings: readings,\r\n', '')],
  ['lectionary-import-harness.js', 'a new order stops getting its readings',
    s => s.replace(ORDER_FILL, '')],
  // The Bible Browser's title box. Two save paths honoured it and the third
  // did not, so a correction typed in reading-slot mode was discarded with
  // nothing said -- and since the API answers "Psalms 96" when asked for
  // "Psalm 96", that is how a hand-added psalm became the one odd spelling
  // on a page of 59 singular ones.
  ['reading-slot-title-harness.js', 'the reading slot ignores the title box again',
    s => s.replace(SLOT_REF, "    var reference = bbState.passage.reference || '';")],
  ['reading-slot-title-harness.js', 'the shared helper stops reading the box',
    s => s.replace(CHOSEN_TYPED, "    var typed = '';")],
  ['reading-slot-title-harness.js', 'a box holding only spaces becomes the reference',
    s => s.replace(CHOSEN_TYPED,
                   "    var typed = titleInput ? String(titleInput.value == null ? '' : titleInput.value) : '';")],
  // Keyed on the API's spelling, the reader never finds the text just
  // fetched and goes back to the API for every corrected reference.
  ['reading-slot-title-harness.js', 'the passage cache is keyed on the API reference',
    s => s.replace(SLOT_CACHE_KEY,
                   '    _passageTextCache[bbNormaliseReference(bbState.passage.reference || reference)] = {')],
  // The thing that must NOT be fixed by coercion. Six live 2026 services
  // deliberately hold non-psalm values in the psalm slot -- theme verses for
  // a preaching series, and a bare "-" for the weeks with no psalm -- so a
  // rewrite that assumes "Psalm N" would destroy real planning.
  ['reading-slot-title-harness.js', 'a Psalms -> Psalm rewrite creeps into the helper',
    s => s.replace(CHOSEN_RETURN, String.raw`    return (typed || (bbState.passage && bbState.passage.reference) || fallback).replace(/\bPsalms\b/, 'Psalm');`)],
  // Drift the other way: the library stops asking the shared helper, which
  // is how the three came to disagree in the first place.
  // Liturgies and Library were folded into Memories and taken off the
  // strip. Putting one back gives the page two entries leading to the
  // same ribbons, which is what was just removed.
  ['liturgy-nav-readings-harness.js', 'a Library entry creeps back into the strip',
    // Inside the STRIP, not the sidebar: the sidebar copy appears first
    // in the file, and a plain replace would change the one the strip
    // checks never look at -- which is how this mutation first passed.
    s => {
      const at = s.indexOf('<nav id="litTopNav"');
      if (at < 0) return s;
      return s.slice(0, at) +
        s.slice(at).replace('data-libfilter="memories"', 'data-libfilter="library"');
    }],
  ['reading-slot-title-harness.js', 'the library stops asking the shared helper',
    s => s.replace(LIB_TITLE, "    var title = bbState.passage.reference || 'Scripture';")],
  // Making the box editable only helps the person who notices the plural.
  // If the suggestion goes back to the API's spelling, the DEFAULT path
  // files psalms as "Psalms N" again and almost nobody will retype it.
  ['reading-slot-title-harness.js', 'the pre-fill suggests the API spelling again',
    s => s.replace(PREFILL,
                   '        if (titleInput) titleInput.value = result.reference || reference;')],
  // The suggestion must rename a LEADING book followed by a number and
  // nothing else. Unanchored, it rewrites any title with the word in it.
  ['reading-slot-title-harness.js', 'the suggestion loses its anchor',
    s => s.replace(SUGGEST_BODY,
                   "    return String(ref == null ? '' : ref).replace(/Psalms/, 'Psalm');")],

  // Four harnesses that nothing here reached. These are their first cases.
  //
  // The altar colours and the jubilee green are the whole visual identity of
  // the app, and reverting --brand to the pre-rebrand blue is the regression a
  // careless sweep would actually make.
  ['theme-colour-harness.js', 'the jubilee green reverts to the old blue',
    s => s.replace(BRAND_GREEN, '--brand: #4a6da7;')],

  // Two services fall on 31 December. Give the Watchnight the morning's key
  // and they collide: one row overwrites the other, and whoever is rostered
  // for the evening quietly disappears.
  ['watchnight-service-harness.js', 'the Watchnight shares the morning service key',
    s => s.replace(WATCHNIGHT_KEY, "dateStr:'Dec 31'")],

  // Auto-Suggest exists so that a second press gives a different answer.
  // Two ways to lose that, caught in two different places: the salt drawn
  // once per run is a textual check, while a salt that never reaches the
  // hash only shows in the spread over 200 runs. The second is why one
  // case here would not have been enough.
  ['autosuggest-shuffle-harness.js', 'the shuffle salt stops being random',
    s => s.replace(SHUFFLE_SALT, 'var _shuffleSalt = 0.5')],
  ['autosuggest-shuffle-harness.js', 'the salt stops reaching the hash',
    s => s.replace(SHUFFLE_HASH, 'var h = 2166136261;')],

  // The one the source comment warns about in so many words: a group rule is
  // satisfied ONCE. Without that, a strict rule demands the same person in
  // every singer row -- she fills Singer 2, and Singer 3 is still required.
  ['duty-group-pairing-harness.js', 'a group rule is never satisfied, so it keeps firing',
    s => s.replace(PAIRING_ANSWERED, '      if (false) return;')],
  // The phone's choir-parts editor. It saves by writing the desktop
  // editor's grammar out and handing it to the same parser, so every one
  // of these produces rows that save cleanly and a page that still looks
  // like a song: a line filed to the wrong part, two moments sung as one,
  // a held vowel printed as a lyric, a second line for a part quietly
  // overwritten by the first.
  ['songbook-editparts-harness.js', "a women's line is saved as everyone's",
    s => s.replace("? 'W: ' : (k === 'men') ? 'M: ' : '[' + l.part + '] '", "? '' : (k === 'men') ? 'M: ' : '[' + l.part + '] '")],
  ['songbook-editparts-harness.js', 'the blank line between moments is dropped, so they merge',
    s => s.replace("out.push(body.join('\\n\\n'));", "out.push(body.join('\\n'));")],
  ['songbook-editparts-harness.js', 'a held note loses its ~',
    s => s.replace("return pre + (l.sustained ? '~' : '') +", "return pre +")],
  ['songbook-editparts-harness.js', 'a second line for the same part is let into the moment',
    s => s.replace("return lk === k || lk === 'both' || k === 'both'; });", "return false; });")],
  ['songbook-editparts-harness.js', 'an empty arrangement is written anyway',
    s => s.replace("if (!parsed.length) { showToast('Nothing to save \\u2014 there are no lines', 'error'); return; }",
                   "if (!parsed.length) { showToast('Nothing to save \\u2014 there are no lines', 'error'); }")],
  ['songbook-editparts-harness.js', 'the rows are not re-read after the write, so the cache keeps invented ids',
    s => s.replace(/(return window\.SBQ_VOICE_LINES\.replaceAll\(base, rows\);\r?\n\s*\}\)\.then\(function\(\) \{\r?\n\s*)return window\.SBQ_VOICE_LINES\.forSong\(base\);/, '$1return rows;')],
  ['songbook-editparts-harness.js', 'a failed write closes the editor and loses the edits',
    s => s.replace(/(_sbVoiceWrite\(ed\.base, ed\.sid, parsed, \{ openSig: ed\.openSig \}\)[\s\S]*?\}\)\.catch\(function\(err\) \{\r?\n\s*)console\.error\(err\);/,
                   '$1_sbmEdClose(); console.error(err);')],
  // The library's Choir parts tab hands the dialog its rows and takes the
  // text back; the dialog must write nothing of its own in that case.
  ['songbook-editparts-harness.js', "another screen's save is written from here anyway",
    s => s.replace("    if (ed.onSave) {", "    if (false && ed.onSave) {")],
  ['songbook-editparts-harness.js', '"Edit as text" hands over an empty page',
    s => s.replace("    var text = _sbmEdToText(ed), take = ed.onText;", "    var text = '', take = ed.onText;")],
  // What a take is called: after the chip on its line, never "Take take".
  ['recordings-harness.js', "a named part's take is called Take again",
    s => s.replace("var who = String(partName || '').trim() || (part === 'men'", "var who = (part === 'men'")],
  ['recordings-harness.js', 'an imported file loses its name',
    s => s.replace("    if (label) return String(label).replace(/", "    if (false) return String(label).replace(/")],

  // Overview Edit: the arrangement as a pad. Every one of these saves
  // cleanly -- a chord line sung by everyone, a section that took the next
  // section's chords, a section put back without the others, a colour
  // drawn for every song on the screen.
  ['songbook-overview-harness.js', 'a chord line is left in the parts text, sung by everyone',
    s => s.replace(/(chords\.push\(\{ words: _sbmPadWords\(lines\[j\], parts\), chord: l\.slice\(Math\.min\(pre, lead\)\)\.replace\(\/\\s\+\$\/, ''\) \}\);)\r?\n\s*continue;/, '$1')],
  ['songbook-overview-harness.js', "a section edited on its own takes the next section's chords",
    s => s.replace("      var hit = V.chordFor(index, g, cursor);\r\n      var name = String(g.section || ''), key = name.trim().toLowerCase();",
                   "      var name = String(g.section || ''), key = name.trim().toLowerCase();")
          .replace("      if (want !== null && (key !== want || runs[key] !== wantRun)) return;\r\n",
                   "      if (want !== null && (key !== want || runs[key] !== wantRun)) return;\r\n      var hit = V.chordFor(index, g, cursor);\r\n")],
  ['songbook-overview-harness.js', 'putting one section back drops the others',
    s => s.replace("      if (inTarget) continue;\r\n      out.push(lines[i]);", "      if (inTarget) continue;")],
  ['songbook-overview-harness.js', "a part's colour is drawn for every song on the screen",
    s => s.replace("    var scope = '[data-choir-song=\"' + String(base).replace(/[\"\\\\]/g, '') + '\"] ';", "    var scope = '';")],
  ['songbook-overview-harness.js', 'an unchanged colour map is written on every save',
    s => s.replace("    if (JSON.stringify(_sbPartColours(base)) === JSON.stringify(colours)) return Promise.resolve();", "")],
  // Chords riding on their words, on a phone.
  ['voice-lines-harness.js', "the phone's chords leave their words",
    s => s.replace("          inl = hit ? V._chordShown(hit, o) : '';", "          inl = '';")],
  ['voice-lines-harness.js', 'a chord in the gap before a word lands on the word that has ended',
    s => s.replace("      for (var i = 0; i < words.length; i++) { if (words[i].e > col) { hit = words[i]; break; } }",
                   "      for (var i = 0; i < words.length; i++) { if (words[i].e >= col) { hit = words[i]; break; } }")],
  // Cutting a run-through into line takes. A wav with the wrong byte rate
  // is a file some players refuse; a take numbered as the one before it
  // reads as the same take twice; a flat waveform hides the choir.
  ['songbook-cut-harness.js', 'the wav claims the wrong byte rate',
    s => s.replace("v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);", "v.setUint32(24, rate, true); v.setUint32(28, rate, true);")],
  ['songbook-cut-harness.js', 'a new take takes the number of the one before it',
    s => s.replace("    return label + ' take ' + (Math.max(n, (names || []).length) + 1);", "    return label + ' take ' + Math.max(n, (names || []).length, 1);")],
  ['songbook-cut-harness.js', 'a column of the waveform shows its last sample, not its loudest',
    s => s.replace("      for (var i = a; i < b; i++) { var v = Math.abs(samples[i]); if (v > m) m = v; }", "      for (var i = a; i < b; i++) { m = Math.abs(samples[i]); }")],
  ['songbook-cut-harness.js', 'the clamp flings a span of exactly a breath to the end',
    s => s.replace("function _sbmCutShort(start, end) { return end - start < 0.3 - 1e-9; }",
                   "function _sbmCutShort(start, end) { return end - start < 0.3; }")],
  ['songbook-cut-harness.js', 'the readout reads 0:60.0 at a minute',
    s => s.replace("    var tenths = Math.round(Math.max(0, Number(t) || 0) * 10);",
                   "    var tenths = Math.max(0, Number(t) || 0) * 10;")],
  // The line offered after a save: the next <option> is the other part of
  // the same words, and a melody cut lands the next seconds on it.
  ['songbook-cut-harness.js', 'the next target is the other part of the same moment',
    s => s.replace("    var j = i + 1; while (j < rows.length && same(rows[j], cur)) j++;",
                   "    var j = i + 1;")],
  ['songbook-cut-harness.js', 'the next target forgets which part was being cut',
    s => s.replace("      var mine = wanted ? moment.find(function(r) { return !unison(r) && _sbmRecSlug(key(r)) === wanted; }) : null;",
                   "      var mine = null;")],
  ['songbook-cut-harness.js', 'the next target hands the picker to whoever sings next',
    s => s.replace("      if (mine || all) return (mine || all).id;",
                   "      if (mine || all) return (mine || all).id;\r\n      return moment[0].id;")],
  // A section sung twice is two sections: editing one by name merged them
  // and the save dropped the second; a chord over a held note's moment was
  // never saved; a line opening with a number lost it to the bar column.
  ['songbook-overview-harness.js', 'editing a section sung twice replaces the wrong time through',
    s => s.replace("        inTarget = same && seenRuns === wantRun;", "        inTarget = same;")],
  ['songbook-overview-harness.js', 'the pad shows every time a section is sung as one',
    s => s.replace("      if (want !== null && (key !== want || runs[key] !== wantRun)) return;", "      if (want !== null && key !== want) return;")],
  ['songbook-overview-harness.js', 'a chord over a held note is put back over the held note',
    s => s.replace("        if (chord && ln === lead) { out.push(_sbmPadIndent(t, o.parts) + chord); chord = ''; }", "        if (chord) { out.push(_sbmPadIndent(t, o.parts) + chord); chord = ''; }")],
  ['songbook-overview-harness.js', 'a line opening with a number loses it to the bars',
    s => s.replace("  function _sbmAllPrefix(text) { return window.lhcVoiceLines._needsAll(text) ? '[All] ' : ''; }",
                   "  function _sbmAllPrefix(text) { return ''; }")],
  ['songbook-cut-harness.js', 'a take moved to General stays on its line',
    s => s.replace("    if (!hit && isLane) hit = moment.find(function(x) { return V.partFamily(x.part) === 'both'; });",
                   "    if (!hit) hit = moment.find(function(x) { return V.partFamily(x.part) === 'both'; });")],
  ['songbook-cut-harness.js', 'a take on a line everyone sings comes loose when it moves',
    s => s.replace("    if (!hit && isLane) hit = moment.find(function(x) { return V.partFamily(x.part) === 'both'; });", "")],
  ['songbook-cut-harness.js', 'cutting for everyone files the next span under one part',
    s => s.replace("      if (mine || all) return (mine || all).id;",
                   "      if (mine || all) return (mine || all).id;\r\n      if (!wanted) return moment[0].id;")],
  ['songbook-cut-harness.js', 'a move renames a take a person named',
    s => s.replace("    if (!s || /^(?:Run-through \\d+|Recording)$/i.test(s)) return true;",
                   "    return true;")],
  // A moved take is numbered after the takes it will sit among. Counting a
  // run-through among a section's takes, or a line take among a slot's,
  // gives it a number that reads as the same take twice.
  ['songbook-cut-harness.js', 'a moved section take is numbered across every section in the slot',
    s => s.replace("return x.line_id == null && _sbmRecTok(x.storage_path) === cat && _sbmSecNorm(x.section) === _sbmSecNorm(rec.section);",
                   "return x.line_id == null && _sbmRecTok(x.storage_path) === cat;")],
  ['songbook-cut-harness.js', 'a moved take counts line takes among the slot takes',
    s => s.replace("return x.line_id == null && _sbmRecTok(x.storage_path) === cat && _sbmSecNorm(x.section) === _sbmSecNorm(rec.section);",
                   "return _sbmRecTok(x.storage_path) === cat && _sbmSecNorm(x.section) === _sbmSecNorm(rec.section);")],

  // The order of worship as data. Each of these is a way an edit made in
  // the Liturgy Builder, or a reading put in anywhere, would stop reaching
  // the projection intact -- and every one of them leaves a screen that
  // looks fine until the next time the schedule is drawn.
  //
  // A restored reading planned again from its own joined text: the response
  // is appended once more on every load (one Gospel reached twenty-six).
  ['liturgy-builder-harness.js', 'a restored reading is planned again instead of drawn as saved',
    s => s.replace('      ? _woScriptureFromSaved(scriptureItem.savedSlides)',
                   '      ? _woScriptureSlides(subLabel, title, content, scriptureItem.singAlleluia)')],
  ['liturgy-builder-harness.js', 'a damaged reading keeps all twenty-six of its responses',
    s => s.replace('        if (seen[key]) return;', '        if (false) return;')],
  ['liturgy-builder-harness.js', 'a text box saved away from the schedule is written twice again',
    s => s.replace("              id: item.id || (_oidPfx + 'content_' + sectionId + '_' + sortOrder),",
                   "              id: _oidPfx + 'content_' + sectionId + '_' + sortOrder,")],
  ['liturgy-builder-harness.js', 'a song is placed by its section kind, not by its section',
    s => s.replace('      for (i = 0; i < list.length && !hit; i++) { if (list[i].id === ref) hit = list[i]; }', '')],
  ['liturgy-builder-harness.js', 'capturing the schedule drops the liturgist notes',
    s => s.replace('      _layout.push(Object.assign({}, _prevEntries[sec.id] || {}, {',
                   '      _layout.push(Object.assign({}, {}, {')],
  ['liturgy-builder-harness.js', 'an item listed twice is collected twice again',
    s => s.replace('    return _woUniqueItems(items);', '    return items;')],

  // The Songbook as step 2: medleys, the inbox, the shared song list. Each
  // of these leaves a page that looks right until the second medley, the
  // second copy of a shared link, or the first move past a medley.
  //
  // A song held by two medleys at once: which one it is sung in depends on
  // which the reader happens to look at.
  ['songbook-step-harness.js', 'a song is in two medleys at once',
    s => s.replace('if (byId[id] && !used[id] && ids.indexOf(id) === -1) ids.push(id);',
                   'if (byId[id] && ids.indexOf(id) === -1) ids.push(id);')],
  ['songbook-step-harness.js', "a medley's songs are listed apart",
    s => s.replace('      if (!m) { out.push(s); if (s.id) done[s.id] = true; return; }',
                   '      if (true) { out.push(s); if (s.id) done[s.id] = true; return; }')],
  ['songbook-step-harness.js', 'a song cannot change places inside its medley',
    s => s.replace('    if (u.md && u.items[ii + delta]) {', '    if (false) {')],
  ['songbook-step-harness.js', 'a dropped song splits the medley it lands in',
    s => s.replace('    var units = _woUnits(seq, medleys);\r\n    var loc = function(id) {',
                   '    var units = _woUnits(seq, []);\r\n    var loc = function(id) {')],
  // The localStorage copy of a share carries the address as it was typed;
  // untrimmed, the link a phone shared arrives in the inbox twice.
  ['songbook-step-harness.js', 'a shared link and its stored copy are two items',
    s => s.replace("    if (it.url) return 'u:' + String(it.url).trim();", "    if (it.url) return 'u:' + String(it.url);")],
  ['songbook-step-harness.js', "moving a link takes the song's own copy with it",
    s => s.replace('return !(d && d.url === url && d.inboxId === item.id);',
                   'return !(d && d.url === url && (!d.inboxId || d.inboxId === item.id));')],
  ['songbook-step-harness.js', 'the shared list loses its section headings',
    s => s.replace("        if (r.section) lines.push('*' + r.section + '*');", '')],
  // close() clears the pending share; set before it, the link never arrived.
  ['songbook-step-harness.js', "the share picker's Send drops the link it sends",
    s => s.replace(/(close\(\);\r?\n(?:\s*\/\/.*\r?\n)*)\s*window\._pendingShareItem = item;\r?\n/, '$1')],
  ['songbook-step-harness.js', 'the Songbook lists a medley apart',
    s => s.replace('    return _woRunWithMedleys(sorted, _woMedleys());', '    return sorted;')],
  ['songbook-step-harness.js', "the builder's undo forgets medleys",
    s => s.replace('      medleys: JSON.stringify((o.template && o.template.medleys) || []),\r\n', '')],

  // Versions of a song. Each of these puts one service's drawings on
  // another's song, or loses which version a service sings, on a page that
  // looks right until the next service opens the song.
  ['songbook-versions-harness.js', 'the card paints every version\'s remarks',
    s => s.replace('    var marks = _sbmMarksOf(base, song && song.versionId, song ? song.__book : undefined), memo = {}, laid = [], byAnchor = {};',
                   '    var marks = _sbmMarks[base] || [], memo = {}, laid = [], byAnchor = {};')],
  ['songbook-versions-harness.js', 'a remark is drawn on Standard whatever the service sings',
    s => s.replace('    if (_sbVerOk === true) mark.version_id = song.versionId || null;\r\n', '')],
  ['songbook-versions-harness.js', 'a version shows remarks that are not its own',
    s => s.replace("      if (!m || (m.version_id || '') !== v) return false;",
                   '      if (!m) return false;')],
  ['songbook-versions-harness.js', 're-drawn words are not a change from the version',
    s => s.replace('      return { key: false, words: _sbVerNorm(w.lyrics) !== _sbVerNorm(v.lyrics) || _sbVerNorm(w.rich) !== _sbVerNorm(v.rich_lyrics) };',
                   '      return { key: false, words: _sbVerNorm(w.lyrics) !== _sbVerNorm(v.lyrics) };')],
  // A version written again from its song's new key has other steps and the
  // same sound; without the sung comparison every service on it is told it
  // has changed key and words, and offered an Update that would undo the move.
  // Somebody's own drawing is theirs until they share it; without the
  // check every private stroke on a chord sheet is drawn for everyone.
  ['songbook-layers-harness.js', 'other people\'s private drawings are shown',
    s => s.replace('    if (owner && m.shared === false) return !!(privOn && privOn[owner]);\r\n', '')],
  ['songbook-layers-harness.js', 'the rubber takes somebody else\'s drawing',
    s => s.replace("if (l.owner && !l.mine) { theirs = theirs || l.ownerName || 'somebody else'; return; }", '')],
  // Earlier versions (2026-11-08): every take says which service it was
  // made for, another service's marked; the read-only view paints the
  // drawings of the version it shows, never the copy in front.
  ['songbook-earlier-versions-harness.js', 'a take recorded in the songbook notes no service',
    s => s.replace('      if (forOrder) ins.order_id = forOrder;\r\n      return sb.from(\'song_recordings\').insert(ins).select();', '      return sb.from(\'song_recordings\').insert(ins).select();')],
  ['songbook-earlier-versions-harness.js', 'a cut forgets the service its recording was made for',
    s => s.replace('var forOrder = (C.rec && C.rec.order_id) ? String(C.rec.order_id) : _sbRecOrderNow();', 'var forOrder = _sbRecOrderNow();')],
  ['songbook-earlier-versions-harness.js', 'another service\'s take passes for this one\'s',
    s => s.replace('if (hereId && o === String(hereId)) return', 'if (hereId) return')],
  ['songbook-earlier-versions-harness.js', 'the read-only view paints the drawings of the copy in front',
    s => s.replace('    if (card && card.__sbmSong) return card.__sbmSong;\r\n', '')],
  ['songbook-earlier-versions-harness.js', 'the preview leaves the choir score\'s drawings off',
    s => s.replace('          : \'<p class="sbm-empty">This song has no choir parts yet.</p>\';\r\n        _sbEvMountOne(cc, temp);\r\n', '          : \'<p class="sbm-empty">This song has no choir parts yet.</p>\';\r\n')],
  ['songbook-earlier-versions-harness.js', 'an earlier service\'s medleys are lost',
    s => s.replace('m.songs.length > 1 && m.songs.indexOf(x.id) !== -1', 'false')],
  // One Versions sheet (2026-11-08): past versions newest first, a song new
  // to a service that was sung before pulses its badge and is pointed out,
  // and a medley kept keeps each song's version.
  // Save / Load Versions (2026-11-09): a tile of its own, and a name saved
  // twice replaces the first, asked first.
  ['songbook-earlier-versions-harness.js', 'Save Versions is back inside More only',
    s => s.replace("(ver ? '<button type=\"button\" class=\"sbv-tile\" data-tile=\"ver\"", "(false ? '<button type=\"button\" class=\"sbv-tile\" data-tile=\"ver\"")],
  ['songbook-earlier-versions-harness.js', 'a name saved again is saved twice',
    s => s.replace('      if (!x) return _sbVerSaveAs(song, name);\r\n', '      return _sbVerSaveAs(song, name);\r\n')],
  ['songbook-earlier-versions-harness.js', 'a version is replaced without asking',
    s => s.replace("}).then(function(ok) { return ok ? _sbVerReplace(song, x) : null; });", "}).then(function() { return _sbVerReplace(song, x); });")],
  ['songbook-earlier-versions-harness.js', 'names differing only in case are taken for two',
    s => s.replace("function _sbVerNameKey(s) { return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim().toLowerCase(); }", "function _sbVerNameKey(s) { return String(s == null ? '' : s); }")],
  // The song view's redesign (2026-12-12, gotcha 153): chords over serif
  // words, the white card, the pinned tiles, Key, Jam Record, the peek.
  ['songbook-redesign-harness.js', 'a chord is placed on every repaint, so the observer loops',
    s => s.replace("if (sp.__x !== at[i]) { sp.style.left = at[i] + 'px'; sp.__x = at[i]; }", "sp.style.left = at[i] + 'px'; sp.__x = at[i];")],
  ['songbook-redesign-harness.js', 'two chords close together run into each other',
    s => s.replace("      x = Math.max(x, prev + gap);\r\n      x = Math.round(x * 2) / 2;", "      x = Math.round(x * 2) / 2;")],
  ['songbook-redesign-harness.js', 'a chord past the end of the words loses its distance',
    s => s.replace("if (x == null || isNaN(x)) x = (endX != null && cols[i] >= len) ? endX + (cols[i] - len) * unit : cols[i] * unit;", "if (x == null || isNaN(x)) x = cols[i] * unit;")],
  ['songbook-redesign-harness.js', 'the serif\'s chords are gridded again, over the wrong syllables',
    s => s.replace("if (ly.classList.contains('sbv-serif')) { if (ly.clientWidth) _sbvFitPlace(ly); return; }", "")],
  ['songbook-redesign-harness.js', 'optical sizing back on, so a smaller pair overflows its row',
    s => s.replace("font-optical-sizing: none;", "font-optical-sizing: auto;")],
  ['songbook-redesign-harness.js', 'the words\' card is filled cream, not white',
    s => s.replace(".sbv-stack > .sbv-words, #sbmRoot#sbmRoot .sbv-stack > .sbm-card--follow { position: relative; padding: 13px 16px 18px; background: #fff;", ".sbv-stack > .sbv-words, #sbmRoot#sbmRoot .sbv-stack > .sbm-card--follow { position: relative; padding: 13px 16px 18px; background: var(--sbv-cream);")],
  ['songbook-redesign-harness.js', 'the tiles scroll away with the page',
    s => s.replace("position: sticky; bottom: calc(8px + env(safe-area-inset-bottom, 0px));", "position: static; bottom: calc(8px + env(safe-area-inset-bottom, 0px));")],
  ['songbook-redesign-harness.js', 'a Key chosen moves by its own steps, not the difference',
    s => s.replace("else if (want !== cur) sbTranspose(song.id, want - cur);", "else if (want !== cur) sbTranspose(song.id, want);")],
  ['songbook-redesign-harness.js', 'a key past a tritone is reached the long way round',
    s => s.replace("var s = k > 6 ? k - 12 : k, name", "var s = k, name")],
  ['songbook-redesign-harness.js', 'the chords switch ignores Choir',
    s => s.replace("function _sbvChordsOn(view, choirOff) { return view === 'choir' ? !choirOff : view !== 'lyrics'; }", "function _sbvChordsOn(view, choirOff) { return view !== 'lyrics'; }")],
  ['songbook-redesign-harness.js', 'Jam Record lights up and records nothing',
    s => s.replace("      document.body.classList.add('sbv-jamming');\r\n      _sbStartRecording();\r\n", "      document.body.classList.add('sbv-jamming');\r\n")],
  ['songbook-redesign-harness.js', 'the level bars read nothing of the room',
    s => s.replace("out[b] = n ? Math.min(1, s / n / 200) : 0;", "out[b] = 0;")],
  ['songbook-redesign-harness.js', 'a recording that fails is silent with the sheet shut',
    s => s.replace("if (msg && type === 'error' && (!sh || sh.style.display === 'none') && typeof showToast === 'function') showToast(msg, 'error');", "")],
  ['songbook-redesign-harness.js', 'the floating Stop pill doubles the Jam tile',
    s => s.replace("body.sbv-jamming #sbRecFloat { display: none !important; }", "")],
  ['songbook-redesign-harness.js', 'Use applies a past version without the look first',
    s => s.replace("(r.kind === 'medley' ? 'sbEvUseMedley' : 'sbVerPeek')", "(r.kind === 'medley' ? 'sbEvUseMedley' : 'sbArrCopy')")],
  // The song view on a phone (2026-12-13, gotcha 155): lines broken at one
  // size, a line's own format, the swipe, and medleys from the Songs list.
  ['songbook-phone-lines-harness.js', 'a long line breaks at the edge, not after its comma',
    s => s.replace('c -= 0.3;', 'c -= 0;')],
  ['songbook-phone-lines-harness.js', 'a row ends on a small word as readily as any',
    s => s.replace('        if (_SBV_WEAK.test(_sbvBareWord(t))) c += 0.12;\r\n', '')],
  ['songbook-phone-lines-harness.js', 'a chord past the words is given no room, and runs off the screen',
    s => s.replace('prev = x + (ch.w || 0); w = Math.max(w, prev);', 'prev = x + (ch.w || 0);')],
  ['songbook-phone-lines-harness.js', 'Lyrics Only lines are set small again rather than broken',
    s => s.replace('    if (ly.classList.contains(\'sbv-serif\')) { if (ly.clientWidth) _sbvFitPlace(ly); return; }\r\n    if (ly.classList.contains(\'sbm-lyrics--nochords\')) return;', '    if (ly.classList.contains(\'sbm-lyrics--nochords\')) return;\r\n    if (ly.classList.contains(\'sbv-serif\')) { if (ly.clientWidth) _sbvFitPlace(ly); return; }')],
  ['songbook-phone-lines-harness.js', 'a line made bigger has no limit',
    s => s.replace('Math.max(0.7, Math.min(1.8, Math.round(', 'Math.max(0.7, Math.min(9, Math.round(')],
  ['songbook-phone-lines-harness.js', 'bold on lines only some of which are bold takes it off the rest',
    s => s.replace('!keys.every(function(k) { return out[k] && out[k][op]; })', '!(out[keys[0]] && out[keys[0]][op])')],
  ['songbook-phone-lines-harness.js', 'the formatting is put on after the lines are broken',
    s => s.replace('_sbvFmtApply(root);\r\n    _sbmFitChordPairs();', '_sbmFitChordPairs();')],
  ['songbook-phone-lines-harness.js', 'a line\'s formatting is lost when the order is opened again',
    s => s.replace('        lineFmt: cust.lineFmt || null     // its lines\' own size and style (2026-12-13)', '        lineFmtX: null')],
  ['songbook-phone-lines-harness.js', 'another device\'s formatting is not drawn here',
    s => s.replace('      if (inc.lineFmt !== undefined && JSON.stringify(inc.lineFmt || null) !== JSON.stringify(song.lineFmt || null)) {', '      if (false) {')],
  ['songbook-phone-lines-harness.js', 'a swipe goes the wrong way',
    s => s.replace('return dx > 0 ? -1 : 1;', 'return dx > 0 ? 1 : -1;')],
  ['songbook-phone-lines-harness.js', 'a swipe over the words changes song too',
    s => s.replace('e.target.closest(\'.sbv-head, .sbv-ctl\')', 'e.target.closest(\'.sbv-head, .sbv-ctl, .sbm-lyrics\')')],
  ['songbook-phone-lines-harness.js', 'the click a swipe ends in presses a button',
    s => s.replace('if (_sbvSwipeAt && Date.now() - _sbvSwipeAt < 450)', 'if (false)')],
  ['songbook-phone-lines-harness.js', 'pressing a link inside a medley joins it again rather than parting it',
    s => s.replace('    if (ma && ma === mb) {\r\n      var at = ma.songs.indexOf(a.id);', '    if (false) {\r\n      var at = ma.songs.indexOf(a.id);')],
  ['songbook-phone-lines-harness.js', 'a song joined onto a medley takes it apart',
    s => s.replace('var A = ma ? ma.songs.slice() : [a.id], B = mb ? mb.songs.slice() : [b.id];', 'var A = [a.id], B = [b.id];')],
  ['songbook-phone-lines-harness.js', 'a link is drawn between two sections',
    s => s.replace('a.itemType === \'blank\' || b.itemType === \'blank\' || !_sbmSameSection(a, b)) return \'\';', 'a.itemType === \'blank\' || b.itemType === \'blank\') return \'\';')],
  ['songbook-phone-lines-harness.js', 'a tick cannot be taken back',
    s => s.replace('if (k >= 0) _sbmMdPick.splice(k, 1); else _sbmMdPick.push(id);', 'if (k < 0) _sbmMdPick.push(id);')],
  ['songbook-phone-lines-harness.js', 'a medley parted loses the songs after the link',
    s => s.replace('      if (after.length >= 2) all.push({ id: \'md_\'', '      if (false) all.push({ id: \'md_\'')],
  ['songbook-phone-lines-harness.js', 'a row dragged in the sheet counts itself and lands a place out',
    s => s.replace('if (i !== k && mids[i] < y) t++;', 'if (mids[i] < y) t++;')],
  ['songbook-phone-lines-harness.js', 'ticking draws the whole list again and loses its scroll',
    s => s.replace('    if (k >= 0) _sbmMdPick.splice(k, 1); else _sbmMdPick.push(id);\r\n    _sbmMdPickPaint();', '    if (k >= 0) _sbmMdPick.splice(k, 1); else _sbmMdPick.push(id);\r\n    _sbmRender();')],
  ['songbook-phone-lines-harness.js', 'a following song\'s words cannot be picked',
    s => s.replace('return (card.classList && card.classList.contains(\'sbm-card--follow\')) ? card.querySelector(\'.sbm-lyrics\') : null;', 'return null;')],
  ['songbook-phone-lines-harness.js', 'a line picked in the next song does not bring it to the front',
    s => s.replace('if (ly.id !== \'sbmLyrics\') return _sbmXpToFront(card.getAttribute(\'data-sbm-song\'), r, ly);', 'if (ly.id !== \'sbmLyrics\') return false;')],
  ['songbook-phone-lines-harness.js', 'the next song is brought forward under a drag',
    s => s.replace('if (_sbmXpPend && !_sbmXpDown) _sbmXpPendSoon(450);', 'if (_sbmXpPend) _sbmXpPendSoon(450);')],
  ['songbook-phone-lines-harness.js', 'a mouse held down again does not stop it',
    s => s.replace('if (!P || _sbmXpDown || _sbmDraw', 'if (!P || _sbmDraw')],
  ['songbook-phone-lines-harness.js', 'the song brought forward jumps to its top',
    s => s.replace('if (root && stay !== true) root.scrollTo({ top: 0, behavior: \'smooth\' });', 'if (root) root.scrollTo({ top: 0, behavior: \'smooth\' });')],
  ['songbook-phone-lines-harness.js', 'the chosen line is not kept where it was on the screen',
    s => s.replace('if (el && el.isConnected && top != null) root.scrollTop += el.getBoundingClientRect().top - top;', 'if (el && el.isConnected && top != null) root.scrollTop += 0;')],
  ['songbook-phone-lines-harness.js', 'the lines are matched space for space',
    s => s.replace('var norm = function(t) { return String(t == null ? \'\' : t).replace(/\\s+/g, \' \').trim(); };\r\n    var want = from.slice(a, b + 1)', 'var norm = function(t) { return String(t == null ? \'\' : t); };\r\n    var want = from.slice(a, b + 1)')],
  ['songbook-phone-lines-harness.js', 'the lines are not chosen in the song brought forward',
    s => s.replace('if (m) { _sbmXp = { sid: song.id, a: m.a, b: m.b, net: 0, before: null }; _sbmXpPaint(); }', 'if (m) { _sbmXpPaint(); }')],
  ['practice-video-playlist-harness.js', 'a recorded video an iPhone left in fragments is not made whole',
    s => s.replace('var whole = A.defragMp4(u8) || A.defragMp4Av(u8);', 'var whole = A.defragMp4(u8);')],
  ['practice-video-playlist-harness.js', 'the audio repair takes a video too',
    s => s.replace('if (String.fromCharCode(b[hp0], b[hp0 + 1], b[hp0 + 2], b[hp0 + 3]) !== \'soun\') return null;', '')],
  ['practice-video-playlist-harness.js', 'a video take is read whole before it plays',
    s => s.replace('if (window.lhcRecVideo && window.lhcRecVideo.isPath(path)) return', 'if (false) return')],
  ['practice-video-playlist-harness.js', 'a recording runs on past 50 MB',
    s => s.replace('if (C.bytes >= V.STOP_AT && mr.state === \'recording\')', 'if (false && mr.state === \'recording\')')],
  ['practice-video-playlist-harness.js', 'the camera page closes while it records',
    s => s.replace('if (C && C.mr && C.mr.state === \'recording\' && force !== true) return', 'if (C && C.mr && C.mr.state === \'recording\' && force === 1) return')],
  ['practice-video-playlist-harness.js', 'Practice Tracks\' Escape closes over the camera page',
    s => s.replace('    if (document.getElementById(\'sbmCam\')) return;', '')],
  ['practice-video-playlist-harness.js', 'a video take plays in an Audio element',
    s => s.replace('var audio = reuse || (vid ? document.createElement(\'video\') : new Audio());', 'var audio = reuse || new Audio();')],
  ['practice-video-playlist-harness.js', 'moving a video takes it out of the video folder',
    s => s.replace('var vdir = _sbmIsVideo(rec) ? \'video/\' : \'\';', 'var vdir = \'\';')],
  ['practice-video-playlist-harness.js', 'an upload over 50 MB is sent anyway',
    s => s.replace('if (blob.size > V.CAP) return Promise.reject(new Error(\'it is larger than 50 MB\'));', '')],
  ['practice-video-playlist-harness.js', 'a video may be stored over another',
    s => s.replace('contentType: blob.type || V.typeOf(ext), upsert: false', 'contentType: blob.type || V.typeOf(ext), upsert: true')],
  ['practice-video-playlist-harness.js', 'any file is taken as a video',
    s => s.replace('if (!V.isFile(f)) return \'That does not look like a video file\';', '')],
  ['practice-video-playlist-harness.js', 'the message no longer says how many recordings each song has',
    s => s.replace("(x.n > 0 ? ' \\u00b7 ' + x.n + ' recording' + (x.n === 1 ? '' : 's') : '')", "''")],
  ['practice-video-playlist-harness.js', 'a take sung by All is named All in the playlist',
    s => s.replace('return [/^(general|everyone|all)$/i.test(part) ? \'\' : part, where]', 'return [/^(general|everyone)$/i.test(part) ? \'\' : part, where]')],
  ['practice-video-playlist-harness.js', 'a code picks another songbook\'s take before this one\'s',
    s => s.replace('var ia = bases && bases[a.song_id] ? 0 : 1, ib = bases && bases[b.song_id] ? 0 : 1;', 'var ia = 0, ib = 0;')],
  ['practice-video-playlist-harness.js', 'a short code is read as one id, not a range',
    s => s.replace('parts.push(\'and(id.gte.\' + r[0] + \',id.lte.\' + r[1] + \')\')', 'parts.push(\'id.eq.\' + r[0])')],
  ['practice-video-playlist-harness.js', 'a code\'s range ends at its first id',
    s => s.replace('return [f(h + \'00000000000000000000000\'), f(h + \'fffffffffffffffffffffff\')];', 'return [f(h + \'00000000000000000000000\'), f(h + \'00000000000000000000000\')];')],
  ['practice-video-playlist-harness.js', 'a /p/ page an old worker answered stays on the shell',
    s => s.replace('if (got && history.replaceState) history.replaceState(null, \'\', \'/\' + L.query(got) + location.hash);', 'if (false) history.replaceState(null, \'\', \'/\' + L.query(got) + location.hash);')],
  ['practice-video-playlist-harness.js', 'the playlist link is not read',
    s => s.replace('window.__DEEPLINK_SBPLAY   = p.get(\'sbPlay\')', 'window.__DEEPLINK_SBPLAY   = null')],
  ['practice-video-playlist-harness.js', 'one take is shared by its long link',
    s => s.replace('book: book, link: _sbTakeShortUrl(song, r)', 'book: book, link: _sbTakeShareUrl(song, r)')],
  ['practice-video-playlist-harness.js', 'Share reads the recordings again though it has them, and its window is blocked',
    s => s.replace('    if (S.loaded) {\n      var m = _sbmTracksText();'.replace(/\n/g, String.fromCharCode(13, 10)), '    if (false) {\n      var m = _sbmTracksText();'.replace(/\n/g, String.fromCharCode(13, 10)))],
  ['practice-video-playlist-harness.js', 'the playlist player plays a video inline nowhere',
    s => s.replace('<video controls autoplay playsinline', '<video controls autoplay')],
  ['songbook-phone-lines-harness.js', 'letting the mouse go does not take the lines',
    s => s.replace('_sbmXpDown = false; if (_sbmXpPend) _sbmXpPendSoon(120);', '_sbmXpDown = false;')],
  ['songbook-earlier-versions-harness.js', 'a replace takes the old drawings off before the new ones are in',
    s => s.replace("        return oldIds.length ? sup.from('song_marks').delete().in('id', oldIds) : { error: null };\r\n", "        return { error: null };\r\n")],
  ['songbook-earlier-versions-harness.js', 'the preview is the width of any sheet again',
    s => s.replace('#sbmSheet[data-sheet="earlier-open"] .sbm-sheet { width: min(470px, 92vw); }', '#sbmSheet[data-sheet="earlier-open"] .sbm-sheet { width: min(460px, 92vw); }')],
  ['songbook-earlier-versions-harness.js', 'past versions are listed oldest first',
    s => s.replace('return tb.localeCompare(ta) || (a.k - b.k);', 'return ta.localeCompare(tb) || (a.k - b.k);')],
  ['songbook-earlier-versions-harness.js', 'the badge of a song sung before no longer pulses',
    s => s.replace("el.classList.toggle('is-pulsing', !!n && el.getAttribute('data-ev-fresh') === '1');", "el.classList.toggle('is-pulsing', false);")],
  ['songbook-earlier-versions-harness.js', 'a copy with the main song\'s words is taken for one with words of its own',
    s => s.replace('return !own || own === t(song.masterLyrics);', 'return !own;')],
  ['songbook-earlier-versions-harness.js', 'a song sung before is never pointed out',
    s => s.replace('if (n && s1 && _sbBaseSongId(s1) === base && _sbEvFresh(s1)) _sbmCoachRecallSoon(s1);', '')],
  ['songbook-earlier-versions-harness.js', 'Use on the main song does nothing',
    s => s.replace("    if (r.kind === 'main') { _sbmCloseSheet(); sbVerUse(''); return; }\r\n", '')],
  ['songbook-earlier-versions-harness.js', 'a saved medley forgets the version each song was sung on',
    s => s.replace("transposeSteps: parseInt(stepsOf ? stepsOf(e) : e.transposeSteps, 10) || 0, versionId: e.versionId || '' };", "transposeSteps: parseInt(stepsOf ? stepsOf(e) : e.transposeSteps, 10) || 0 };")],
  ['songbook-earlier-versions-harness.js', 'a medley used again comes back on Standard',
    s => s.replace('    if (ed.vers && ed.useKeys) _mdsApplyVersions(ed.vers);\r\n', '')],
  ['songbook-coach-harness.js', 'Show the tips again leaves out the past-versions hint',
    s => s.replace('if (_sbmCoachDrawAt()) { _sbmCoachDraw(true); _sbmReplayRecall(); return; }', 'if (_sbmCoachDrawAt()) { _sbmCoachDraw(true); return; }')],
  // Slide parts in the LCD rail (2026-11-08): a song marks a part once and
  // the rail carries it down the slides that finish it; a heading the
  // operator adds is a SIBLING of .wo-slide-content, which is the only
  // reason it never reaches the congregation's screen.
  ['lcd-rail-parts-harness.js', 'every slide starts a part of its own, so nothing is carried down',
    s => s.replace('if (own || !cur) { cur = { label: own, start: i, size: 0 }; runs.push(cur); }',
                   '{ cur = { label: own, start: i, size: 0 }; runs.push(cur); }')],
  ['lcd-rail-parts-harness.js', 'the heading goes INSIDE the slide content, and onto the wall',
    s => s.replace('if (content && content.parentNode) content.parentNode.insertBefore(el, content);',
                   'if (content) content.appendChild(el);')],
  ['lcd-rail-parts-harness.js', 'an empty heading leaves an empty element behind',
    s => s.replace('if (!t) { if (el) el.remove(); return; }', 'if (!t) return;')],
  ['lcd-rail-parts-harness.js', 'a song goes back to one flat run of rows with no heading row',
    s => s.replace('            rowsHtml += _lcdBuildItemGroupRow(\'song\', groupTitle, _songBoxes.length, songId, sectionId);\r\n', '')],

  // ---- The Slide Editor as a window over the console (2026-11-15) -------
  // The operator asked for the editor panel out of the outputs row, the
  // Media Tray taller and brighter, Barrier beside Songbook, and All Slides
  // on every heading.
  // ---- PowerPoint in LCD Projection (2026-11-22) ------------------------
  // The operator asked for the folder shared, two ways into a section, a
  // full-screen projection, a faster and sharper import, and a phone that
  // can do it.
  // ---- The follow-up round (2026-11-22) --------------------------------
  // ---- Dragging subsections and song structures (2026-11-26) ----------
  // The operator, on a marked-up rail: "drag and drop to reorder
  // subsections ... and song structures (verse, chorus, etc.)", the changes
  // to reach the Songbook and the Liturgy Library too.
  ['lcd-rail-reorder-harness.js', 'a verse moves one slide and leaves its heading behind',
    s => s.replace("    var moving = _lcdRunBoxes(from), onto = _lcdRunBoxes(row);",
                   "    var moving = [_lcdRailRowMap[from.id]], onto = _lcdRunBoxes(row);")],
  ['lcd-rail-reorder-harness.js', 'a run dropped below its neighbour lands one place off',
    s => s.replace("    var dest = to + (below ? 1 : 0);\r\n    if (dest > from) dest--;",
                   "    var dest = to + (below ? 1 : 0);")],
  ['lcd-rail-reorder-harness.js', 'moving a verse scrambles the words of a song it cannot pair up',
    s => s.replace("    if (!labelled.length || labelled.length !== runs.length) return 'mismatch';", "")],
  ['lcd-rail-reorder-harness.js', 'the words are written straight, so other devices never hear of it',
    s => s.replace("    if (typeof _sbSetCopyWords === 'function') _sbSetCopyWords(song, _lcdBlocksText(moved));\r\n    else song.customLyrics = _lcdBlocksText(moved);",
                   "    song.customLyrics = _lcdBlocksText(moved);")],
  ['lcd-rail-reorder-harness.js', 'a moved verse swaps backgrounds with the slide that took its place',
    // Anchored by the line that FOLLOWS it: _lcdDoRemoveItemGroup
    // captures backgrounds the same way, and a bare match took that one
    // instead (gotcha 124), leaving this harness green with its own line
    // untouched.
    s => s.replace("    var bgs = sectionId ? _lcdCaptureSectionBgs(sectionId) : null;\r\n    var wordsMoved = songId", "    var bgs = null;\r\n    var wordsMoved = songId")],
  ['lcd-rail-reorder-harness.js', 'the rail jumps back to the live slide after a part is moved',
    s => s.replace("    _lcdRailFocusOn(_lcdFindRunRow(key, dest));\r\n", "")],
  ['lcd-rail-reorder-harness.js', 'a reading gets a drag handle its template slot will undo',
    s => s.replace("    var _drag = (kind === 'song' || kind === 'liturgy') && groupId && sectionId;",
                   "    var _drag = !!(groupId && sectionId);")],
  ['lcd-rail-reorder-harness.js', 'a part dropped on itself is taken for a move',
    s => s.replace("    if (from.id === to.id && from.sec === to.sec) return false;", "")],
  ['lcd-rail-reorder-harness.js', 'a song reorder moves every other song in the order too',
    s => s.replace("      songOrderSections = _woWriteSeq(songOrderSections, seqOld, seqNew);",
                   "      songOrderSections = seqNew.concat(songOrderSections.filter(function(x) { return seqOld.indexOf(x) === -1; }));")],
  ['lcd-rail-reorder-harness.js', 'a half-matched song list is written anyway',
    s => s.replace("    if (seqNew.length !== seqOld.length) return;", "")],
  ['lcd-rail-reorder-harness.js', 'a liturgy reorder renumbers items in other sections',
    s => s.replace("    slots.forEach(function(at, k) { all[at] = seqNew[k]; });",
                   "    currentOrderData.allItems = seqNew.concat(all.filter(function(x) { return mine.indexOf(x) === -1; }));")],
  ['lcd-rail-reorder-harness.js', 'a song moved to a section that already sings it makes two copies',
    s => s.replace("      var dup = _woSongCopyIn(song.songId || song.id, toSec);", "      var dup = null;")],
  ['lcd-rail-reorder-harness.js', 'moving a song out of a section records it as taken out of the service',
    s => s.replace("    if (typeof removeSongFromSection === 'function') removeSongFromSection(null, from.sec, from.id, { remote: true });",
                   "    if (typeof removeSongFromSection === 'function') removeSongFromSection(null, from.sec, from.id);")],
  ['lcd-rail-reorder-harness.js', '...and the next save drops it for good',
    s => s.replace("        delete _woSongsTakenOutOfSections[song.id];", "")],
  ['lcd-rail-reorder-harness.js', 'a moved liturgy keeps the id that names its old section',
    s => s.replace("    var newId = _lbdPfx() + 'liturgy_' + it.sourceId + '_' + toSec;",
                   "    var newId = it.id;")],
  ['lcd-rail-reorder-harness.js', '...and the template puts the default back in the section it left',
    s => s.replace("    _lbdNoteCleared(from.sec, it.sourceId);\r\n    it.sectionId = toSec;",
                   "    it.sectionId = toSec;")],
  ['lcd-rail-reorder-harness.js', 'a second copy of one liturgy is allowed into a section',
    s => s.replace("    if (all.some(function(x) { return x && x !== it && x.itemType === 'liturgy' && x.sourceId === it.sourceId && x.sectionId === toSec; })) {",
                   "    if (false) {")],
  ['lcd-rail-reorder-harness.js', 'a section heading stops taking an item dropped on it',
    s => s.replace("        _lcdItemToSection(moving, targetSectionId, _lcdItemFirstIn(targetSectionId));", "")],
  ['rail-drag-harness.js', 'the part badges stop being handles at all',
    s => s.replace("      row.classList.add('lcd-rail-movable');\r\n      row.addEventListener('dragend', _lcdRunDragEnd);", "")],
  // ---- Found by npm run audit (2026-11-27) ----------------------------
  ['lcd-rail-reorder-harness.js', 'a part moved from the end runs straight into the next one',
    s => s.replace("      if (i < list.length - 1) {\r\n        if (!lines.length || String(lines[lines.length - 1]).trim()) lines.push('');\r\n      } else {",
                   "      if (false) {\r\n      } else {")],
  ['lcd-rail-reorder-harness.js', '...and the song is left ending in a blank line',
    s => s.replace("        while (lines.length && !String(lines[lines.length - 1]).trim()) lines.pop();", "")],
  ['lcd-rail-reorder-harness.js', 'the blank lines inside a verse are normalised away too',
    s => s.replace("    var list = (blocks || []).map(function(b) { return (b.lines || []).slice(); });",
                   "    var list = (blocks || []).map(function(b) { return (b.lines || []).filter(function(l) { return String(l).trim(); }); });")],
  // ---- Round three (2026-11-27): the slides stopped lighting up -------
  ['lcd-rail-reorder-harness.js', 'the media drop zone paints every slide the pointer crosses again',
    s => s.replace("  function _lcdRailDragging() {\r\n    return !!(_lcdDragRowId || _lcdDragSectionId || _lcdDragSongId ||\r\n              _lcdDragItem || _lcdDragRunId);\r\n  }",
                   "  function _lcdRailDragging() {\r\n    return !!(_lcdDragRowId || _lcdDragSectionId || _lcdDragSongId);\r\n  }")],
  ['lcd-rail-reorder-harness.js', '...or stops standing down for a rail drag at all',
    s => s.replace("      if (_lcdRailDragging()) return;\r\n      var t = targets(e);\r\n      if (!t.railRow", "      var t = targets(e);\r\n      if (!t.railRow")],
  ['lcd-rail-reorder-harness.js', 'the insertion line is put inside the rail, where an ancestor clips it',
    s => s.replace("      el.className = 'lcd-rail-ins-line';\r\n      document.body.appendChild(el);",
                   "      el.className = 'lcd-rail-ins-line';\r\n      (document.getElementById('lcdCompactRail') || document.body).appendChild(el);")],
  ['lcd-rail-reorder-harness.js', 'the line swallows the dragover it is drawn for',
    s => s.replace("border-radius: 2px; pointer-events: none;", "border-radius: 2px;")],
  ['lcd-rail-reorder-harness.js', 'the line is left stranded across the screen after a drag',
    s => s.replace("    _lcdInsLineOff();\r\n    _lcdClearDropMarkers();", "    _lcdClearDropMarkers();")],
  ['lcd-rail-reorder-harness.js', '...and no other path takes it away either',
    s => s.replace("    if (!_lcdDragItem) _lcdInsLineOff();", "")],
  ['lcd-rail-reorder-harness.js', 'a subsection not in the rail is treated as the first one',
    s => s.replace("      if (all[i].getAttribute('data-item-id') === it.id) return i;\r\n    }\r\n    return -1;",
                   "      if (all[i].getAttribute('data-item-id') === it.id) return i;\r\n    }\r\n    return 0;")],
  // ---- The operator's second round (2026-11-27) -----------------------
  // "don't have to reach all the way to the subsection header"; "the focus
  // should remain [where] I dragged and dropped"; adding a section should
  // reach the Liturgy Builder and look like it does there.
  ['lcd-rail-reorder-harness.js', 'only the subsection heading takes a drop again',
    s => s.replace("    if (p.kind === 'item' && c('#lcdCompactRail')) _lcdItemRailDrop(ev);", "")],
  ['lcd-rail-reorder-harness.js', 'the rail binds the drag afresh on every render',
    s => s.replace("    if (rail.__lcdPtrBound) return;\r\n    rail.__lcdPtrBound = true;", "")],
  ['lcd-rail-reorder-harness.js', 'a slide row no longer latches on to its subsection',
    s => s.replace("    var row = el.closest('.lcd-rail-slide-row');\r\n    if (row) return _lcdItemForBox(_lcdRailRowMap[row.id]);", "")],
  ['lcd-rail-reorder-harness.js', 'a reading becomes a drop target its template slot will undo',
    s => s.replace("    if (box.getAttribute('data-source') === 'scripture') return null;", "")],
  ['lcd-rail-reorder-harness.js', 'which side is read from the pointer again, so it flips as you cross a slide',
    s => s.replace("    _lcdItemDropBelow = _lcdItemSide(_lcdItemRailAt(_lcdDragItem), _lcdItemRailAt(to));",
                   "    _lcdItemDropBelow = e.clientY > (top + bottom) / 2;")],
  ['lcd-rail-reorder-harness.js', 'the marker goes back to a class on the hovered slide row',
    s => s.replace("    _lcdInsLineAt(_lcdItemDropBelow ? bottom : top);",
                   "    e.target.classList.add(_lcdItemDropBelow ? 'lcd-rail-drop-below' : 'lcd-rail-drop-above');")],
  ['lcd-rail-reorder-harness.js', 'after a move the rail goes back to the projecting slide',
    s => s.replace("    _lcdSkipRevealUntil = Date.now() + 2000;\r\n    _lcdJustMoved = { find: find, until: Date.now() + 2000 };",
                   "    _lcdJustMoved = { find: find, until: Date.now() + 2000 };")],
  ['lcd-rail-reorder-harness.js', 'the moved row is never brought into view',
    s => s.replace("        el.scrollIntoView({ block: 'center' });", "")],
  ['lcd-rail-reorder-harness.js', 'it gives up when the render has not happened yet',
    s => s.replace("      if (tries++ < 20) setTimeout(go, 50);", "")],
  ['lcd-rail-reorder-harness.js', 'each tick holds a stale node the save\'s refresh replaced',
    s => s.replace("            var now = null;\r\n            try { now = find(); } catch (e) { now = null; }\r\n            if (!now) return;", "            var now = el;")],
  ['lcd-rail-reorder-harness.js', 'the renderer stops re-marking the row it just replaced',
    s => s.replace("    if (_lcdJustMoved && Date.now() < _lcdJustMoved.until) {", "    if (false) {")],
  ['lcd-rail-reorder-harness.js', 'a section move throws the operator somewhere else',
    s => s.replace("    _lcdRailFocusOn(_lcdFindSectionRow(draggedId));\r\n", "")],
  ['lcd-rail-reorder-harness.js', 'a subsection move does the same',
    s => s.replace("    _lcdRailFocusOn(_lcdFindItemRow(from.kind, from.id, from.sec));\r\n", "")],
  ['lcd-rail-reorder-harness.js', 'Add New Section goes back to a bare text prompt',
    s => s.replace("    _lbdOpenMenu(at, 'Add a section', _LBD_SEC_KINDS.map(function(k) {\r\n      return { label: k.label, icon: k.icon, run: function() { _lcdAskSection(k.title); } };\r\n    }));",
                   "    _lcdAskSection('');")],
  ['lcd-rail-reorder-harness.js', 'a section added in the LCD is gone on the next load',
    s => s.replace("    if (typeof autoSaveOrder === 'function') autoSaveOrder();\r\n    if (typeof _lcdRenderCompactRail === 'function') _lcdRenderCompactRail();\r\n    _lcdRailFocusOn(_lcdFindSectionRow(sectionId));",
                   "    if (typeof _lcdRenderCompactRail === 'function') _lcdRenderCompactRail();\r\n    _lcdRailFocusOn(_lcdFindSectionRow(sectionId));")],
  ['lcd-rail-reorder-harness.js', '...or never reaches the layout the Builder reads',
    s => s.replace("    _captureCurrentLayout(); // the layout the Builder reads", "")],
  ['lcd-rail-reorder-harness.js', 'the Add New Section buttons hand the menu nothing to hang off',
    s => s.replace('WO.addNewSection(this)', 'WO.addNewSection()')],
  // -- the three the browser found, and nothing else would have --------
  ['lcd-rail-reorder-harness.js', 'a reorder wipes every part heading from the song',
    s => s.replace("      return { index: i, content: s.content, richHtml: s.richHtml, background: s.background,\r\n               header: _h || s.header || '' };",
                   "      return { index: i, content: s.content, richHtml: s.richHtml, background: s.background };")],
  ['lcd-rail-reorder-harness.js', '...or takes the heading from the model instead of the box',
    s => s.replace("      var _h = (typeof _lcdOwnHeader === 'function') ? _lcdOwnHeader(box) : '';", "      var _h = '';")],
  ['lcd-rail-reorder-harness.js', 'the move is applied twice: once to the boxes and once to the words',
    s => s.replace("    if (wordsMoved !== 'ok') {", "    if (true) {")],
  ['lcd-rail-reorder-harness.js', '...or the words are moved after the boxes, so the runs are read too late',
    s => s.replace("    var wordsMoved = songId ? _lcdMoveSongWords(songId, iFrom, dest) : 'na';\r\n    if (wordsMoved !== 'ok') {",
                   "    var wordsMoved = 'na';\r\n    if (wordsMoved !== 'ok') {")],
  ['lcd-rail-reorder-harness.js', 'the old order\'s headings survive onto the new one',
    s => s.replace("    [song.savedSlides, song.slides].forEach(function(list) {\r\n      if (Array.isArray(list)) list.forEach(function(sl) { if (sl) sl.header = ''; });\r\n    });", "")],
  ['lcd-rail-reorder-harness.js', 'a liturgy is looked up by an id the DOM does not carry',
    s => s.replace("      return mine.filter(function(it) { return it.sourceId === id; })[0];",
                   "      return mine.filter(function(it) { return it.id === id; })[0];")],
  ['lcd-rail-reorder-harness.js', '...and the cross-section move cannot find it either',
    s => s.replace("    var it = _lcdLitItem(from.id, from.sec);",
                   "    var it = all.filter(function(x) { return x && x.id === from.id; })[0];")],
  ['lcd-rail-reorder-harness.js', 'the moved liturgy\'s DOM id is rewritten, so every later lookup misses',
    s => s.replace("    nodes.forEach(function(nd) {\r\n      if (nd.getAttribute && nd.getAttribute('data-section')) nd.setAttribute('data-section', toSec);",
                   "    nodes.forEach(function(nd) {\r\n      if (nd.getAttribute && nd.getAttribute('data-liturgy-id')) nd.setAttribute('data-liturgy-id', newId);\r\n      if (nd.getAttribute && nd.getAttribute('data-section')) nd.setAttribute('data-section', toSec);")],
  ['lcd-rail-reorder-harness.js', 'the new drags are never wired up',
    s => s.replace("    _lcdWirePartDrag(rail);\r\n    _lcdWireItemDrag(rail);\r\n", "")],
  ['lcd-pptx-harness.js', 'a removed presentation leaves its 24MB file in Storage',
    s => s.replace("      else if (_p) { try { deleteFromSupabase(_p); } catch (e) { console.warn('[LHC] could not delete the stored file:', e); } }", '')],
  ['lcd-pptx-harness.js', 'expanding a file from the folder files a second copy of it',
    s => s.replace("            if (!opts.fromFolder) _woRememberInFolder(result, _capFileName);",
                   "            _woRememberInFolder(result, _capFileName);")],
  ['lcd-pptx-harness.js', '...because the folder stops saying the file came from it',
    s => s.replace("        addSlidesFromFiles(sectionId, [file], { fromFolder: true });",
                   "        addSlidesFromFiles(sectionId, [file]);")],
  ['lcd-pptx-harness.js', 'the Media Tray goes back to the browser\'s own dialog',
    s => s.replace("      window.lhcAskToast({\r\n        title: isDoc ? 'Remove this presentation from the folder?' : 'Remove this from the media library?',",
                   "      if (!window.confirm(msg)) return; deleteBackground(bgId); return; window.lhcAskToast({\r\n        title: isDoc ? 'Remove this presentation from the folder?' : 'Remove this from the media library?',")],
  ['lcd-pptx-harness.js', 'taking a presentation out of a section blocks the page again',
    s => s.replace("      }).then(function(yes) { if (yes) _removePptNow(sectionId, containerId, silent); });",
                   "      }); if (!confirm('Remove it?')) return; _removePptNow(sectionId, containerId, silent);")],
  ['lcd-pptx-harness.js', 'the split-out removal loses the name it reports',
    s => s.replace("    var name = (data && data.fileName) ? data.fileName : 'This presentation';\r\n", "")],
  ['lcd-pptx-harness.js', 'a presentation is reported as a deleted background again',
    s => s.replace("    showToast(_goneDoc ? 'Presentation removed from the folder' : 'Background deleted', 'info');",
                   "    showToast('Background deleted', 'info');")],
  ['lcd-pptx-harness.js', 'a tap away from the question answers YES',
    s => s.replace("      if (el.contains(e.target)) return;\r\n      done(false);", "      if (el.contains(e.target)) return;\r\n      done(true);")],
  ['lcd-pptx-harness.js', '...and that tap reaches the tile underneath it',
    s => s.replace("      document.addEventListener('click', eat, true);\r\n      setTimeout(function() { document.removeEventListener('click', eat, true); }, 700);", "")],
  ['lcd-pptx-harness.js', 'the toast CSS goes back inside a phone-width media query',
    s => s.replace("\r\n.lhc-asktoast {\r\n  position: fixed; z-index: 10062;",
                   "\r\n@media (max-width: 640px) { .lhc-asktoast {\r\n  position: fixed; z-index: 10062;")],
  // ---- Google Slides is the engine of choice (2026-11-23) --------------
  // The operator picked Slides over Microsoft's viewer: rm=minimal puts no
  // third-party bar on the wall, and Slides is addressable per slide.
  ['lcd-pptx-harness.js', 'Microsoft\'s viewer is preferred, so its banner is back on the wall',
    s => s.replace('    if (deck.googleSlidesId) return \'slides\';',
                   '    if (false) return \'slides\';')],
  ['lcd-pptx-harness.js', 'a Slides deck is projected whole, losing the per-slide control it was chosen for',
    s => s.replace('    if (_pptLiveEngine(deck) === \'slides\') return _pptSlideEmbedUrl(deck, slide) || \'\';',
                   '    if (_pptLiveEngine(deck) === \'slides\') return _pptSlideEmbedUrl(deck, null) || \'\';')],
  ['lcd-pptx-harness.js', 'the Start Slide Show notice is shown for Slides too, where there is no such button',
    s => s.replace('    if (!deck.__liveSaid && _pptLiveEngine(deck) === \'office\') {',
                   '    if (!deck.__liveSaid) {')],
  ['lcd-pptx-harness.js', 'a deck that is not live still claims an engine',
    s => s.replace('    if (!deck || _pptPlayMode(deck) !== \'live\') return \'\';',
                   '    if (!deck) return \'\';')],
  ['lcd-pptx-harness.js', 'an embedded deck goes back inside the barrier and loses its edges',
    s => s.replace('      // embedded deck lost its outer 5% on every edge (gotcha 113).\r\n      \'    content.innerHTML = "";\' +\r\n      \'    content.style.padding = "0";\' +\r\n      \'    _showProjLive(data.src);\' +',
                   '      // embedded deck lost its outer 5% on every edge (gotcha 113).\r\n      \'    content.style.padding = "0";\' +\r\n      \'    content.innerHTML = "<iframe></iframe>";\' +')],
  // ---- Playing a deck with its animations (2026-11-23) ----------------
  // The operator asked for .pptx and Canva decks to play WITH their
  // animations. The image pipeline cannot, so the file is handed to
  // Microsoft's viewer, or to a Canva/Slides link or an MP4 -- with the
  // pictures kept as the fallback for when the internet drops.
  ['lcd-pptx-harness.js', 'a deck with nothing set plays live, which cannot work offline',
    s => s.replace('    return (m && _PPT_MODES[m]) ? m : \'images\';',
                   '    return (m && _PPT_MODES[m]) ? m : \'live\';')],
  ['lcd-pptx-harness.js', 'the viewer that renders flat pictures is used, so nothing animates',
    s => s.replace('    return \'https://view.officeapps.live.com/op/view.aspx?src=\' + encodeURIComponent(fileUrl);',
                   '    return \'https://view.officeapps.live.com/op/embed.aspx?src=\' + encodeURIComponent(fileUrl);')],
  ['lcd-pptx-harness.js', 'the file is passed unencoded, so a path with a space breaks',
    s => s.replace('    return \'https://view.officeapps.live.com/op/view.aspx?src=\' + encodeURIComponent(fileUrl);',
                   '    return \'https://view.officeapps.live.com/op/view.aspx?src=\' + fileUrl;')],
  ['lcd-pptx-harness.js', 'offline is asked of navigator.onLine, which lies on church wi-fi',
    s => s.replace('    try { return !(window.LHC_Net && window.LHC_Net.offline()); } catch (e) { return true; }',
                   '    try { return navigator.onLine; } catch (e) { return true; }')],
  ['lcd-pptx-harness.js', 'a live deck is attempted with the uplink down, so the wall stays empty',
    s => s.replace('    if (!_pptLiveOk()) {',
                   '    if (false) {')],
  ['lcd-pptx-harness.js', 'a deck with no file of its own stops looking in the shared folder',
    s => s.replace('    return _pptOfficeUrl(_pptSourceUrlFor(deck));',
                   '    return _pptOfficeUrl(deck.sourceUrl || \'\');')],
  ['lcd-pptx-harness.js', '...or finds the folder\'s copy even when the deck has its own',
    s => s.replace('    if (deck.sourceUrl) return deck.sourceUrl;',
                   '')],
  ['lcd-pptx-harness.js', 'the original file is thrown away at import again',
    s => s.replace('        currentSermonSlides[sectionId].sourceUrl = supabaseUrl || \'\';',
                   '')],
  ['lcd-pptx-harness.js', 'how a deck plays is not saved, so it is pictures again on reload',
    s => s.replace('              playMode: _pd.playMode || \'\',',
                   '')],
  ['lcd-pptx-harness.js', '...or is saved and never read back',
    s => s.replace('                playMode: item.content.playMode || \'\',',
                   '')],
  ['lcd-pptx-harness.js', 'a live deck is projected inside the safe-zone barrier and clipped',
    s => s.replace('      \'#projSlide iframe, #projSlide video { width: 100%; height: 100%; border: 0; display: block; background: #000; }\' +',
                   '')],
  ['lcd-pptx-harness.js', 'the operator is never told to press Start Slide Show',
    s => s.replace('      showToast(\'Press Start Slide Show on the projector to play the animations. \' +',
                   '      showToast(\'Playing. \' +')],
  ['lcd-pptx-harness.js', 'the Program mirror plays its own sound beside the congregation',
    s => s.replace('        ? \'<video muted playsinline autoplay><source src="\' + escapeHtml(data.src) + \'"></video>\'',
                   '        ? \'<video controls playsinline autoplay><source src="\' + escapeHtml(data.src) + \'"></video>\'')],
  // ---- A deck projects where it was selected (2026-11-23) --------------
  // The operator: Project opened at the start of the liturgy, folding a
  // section jumped the rail back, and a page showed as a small card.
  ['lcd-pptx-harness.js', 'Project opens at the top of the liturgy again, not at the chosen page',
    s => s.replace('    if (at < 0 && selectedSlideBox) at = _wofsSlides.indexOf(selectedSlideBox);\r\n    if (at < 0 && _selectedPptContainer) at = _wofsSlides.indexOf(_selectedPptContainer);',
                   '')],
  ['lcd-pptx-harness.js', '...and the fallback goes back behind an else, where it never runs',
    s => s.replace('    if (at < 0 && selectedSlideBox) at = _wofsSlides.indexOf(selectedSlideBox);',
                   '    if (at < 0 && false) at = _wofsSlides.indexOf(selectedSlideBox);')],
  ['lcd-pptx-harness.js', 'arrowing into a sermon deck projects a blank slide again',
    s => s.replace('    var _pp = _pptPageAt(box);',
                   '    var _pp = box.classList.contains(\'wo-ppt-slide\') ? _pptPageAt(box) : null;')],
  ['lcd-pptx-harness.js', 'the Slide Editor stays open over a page the arrow keys land on',
    s => s.replace('      if (typeof _lcdSetEditorVisible === \'function\') _lcdSetEditorVisible(false);\r\n      var pptSid = _pp.sectionId, pptIdx = _pp.idx, pptData = _pp.data;',
                   '      var pptSid = _pp.sectionId, pptIdx = _pp.idx, pptData = _pp.data;')],
  ['lcd-pptx-harness.js', 'the presenter overlay draws a deck as an empty slide again',
    s => s.replace('    var _pp2 = _pptPageAt(box);',
                   '    var _pp2 = box.classList.contains(\'wo-ppt-slide\') ? _pptPageAt(box) : null;')],
  ['lcd-pptx-harness.js', 'a page smaller than the screen sits as a small card in the middle of it',
    s => s.replace('          fsCtx2.innerHTML = \'<img src="\' + pptSlide2.data + \'" style="width:100vw;height:100vh;object-fit:contain;display:block;"',
                   '          fsCtx2.innerHTML = \'<img src="\' + pptSlide2.data + \'" style="max-width:100vw;max-height:100vh;object-fit:contain;display:block;"')],
  ['lcd-pptx-harness.js', 'a deck is 19 blank thumbs in the presenter filmstrip again',
    s => s.replace('      var _fp = _pptPageAt(item);\r\n      if (_fp) {',
                   '      var _fp = null;\r\n      if (_fp) {')],
  ['lcd-pptx-harness.js', 'the Program box draws a page inside the 30px it keeps for words',
    s => s.replace('      img.className = \'wo-preview-slide-img lcd-slide-bleed\';\r\n      img.src = data.data;',
                   '      img.className = \'wo-preview-slide-img\';\r\n      img.src = data.data;')],
  ['lcd-pptx-harness.js', '...and so does the Projection Preview',
    s => s.replace('      img.className = \'wo-preview-slide-img lcd-slide-bleed\';\r\n      img.src = slide.data;',
                   '      img.className = \'wo-preview-slide-img\';\r\n      img.src = slide.data;')],
  ['lcd-pptx-harness.js', 'the preview padding is zeroed for good again, so text after a deck loses its margins',
    s => s.replace('      screen.style.padding = \'\';\r\n\r\n      var img = document.createElement(\'img\');',
                   '      screen.style.padding = \'0\';\r\n\r\n      var img = document.createElement(\'img\');')],
  ['lcd-pptx-harness.js', 'the bleed rule goes back inside a phone-width media query',
    s => s.replace('  .wo-preview-screen .wo-preview-slide-img.lcd-slide-bleed {',
                   '  @media (max-width: 640px) { .wo-preview-screen .wo-preview-slide-img.lcd-slide-bleed {')],
  ['lcd-pptx-harness.js', '...or stops overriding the max-width that sized it to fit the padding',
    s => s.replace('    width: 100%; height: 100%; max-width: none; max-height: none;',
                   '    width: 100%; height: 100%;')],
  ['lcd-pptx-harness.js', 'folding a section jumps the rail back to whatever is live',
    s => s.replace('    if (typeof _lcdRailHoldScroll === \'function\') _lcdRailHoldScroll();\r\n    if (_lcdCollapsedSections[sectionId]) delete _lcdCollapsedSections[sectionId];',
                   '    if (_lcdCollapsedSections[sectionId]) delete _lcdCollapsedSections[sectionId];')],
  ['lcd-pptx-harness.js', '...or holds it too late, after the state the rail is drawn from has changed',
    s => s.replace('    if (typeof _lcdRailHoldScroll === \'function\') _lcdRailHoldScroll();\r\n    if (_lcdCollapsedSections[sectionId]) delete _lcdCollapsedSections[sectionId];',
                   '    if (_lcdCollapsedSections[sectionId]) delete _lcdCollapsedSections[sectionId];\r\n    if (typeof _lcdRailHoldScroll === \'function\') _lcdRailHoldScroll();')],
  ['lcd-pptx-harness.js', 'every presentation page in the order shares one key with every other',
    s => s.replace('      if (_isPptPageEl(e)) {',
                   '      if (e.nodeType === 1 && e.classList && e.classList.contains(\'wo-ppt-slide\')) {')],
  ['lcd-pptx-harness.js', 'the first page of every deck reads as a page that is not there',
    s => s.replace('    if (!sid || isNaN(idx)) return null;',
                   '    if (!sid || !idx) return null;')],
  ['lcd-pptx-harness.js', 'a page is looked up by the attribute it may not carry',
    s => s.replace('    var sid = el.getAttribute(\'data-ppt-section\') || el.getAttribute(\'data-section\');',
                   '    var sid = el.getAttribute(\'data-section\');')],
  ['slide-editors-harness.js', 'the second Enter in a row is an ordinary new line again',
    s => s.replace("    return (sinceLastEnter >= 0 && sinceLastEnter < ASL_DBL_MS) ? 'split' : 'line';",
                   "    return 'line';")],
  ['slide-editors-harness.js', 'a blank line no longer breaks the slide on one press',
    s => s.replace("    if (t === '') return 'break';",
                   "    if (false) return 'break';")],
  ['slide-editors-harness.js', 'two Enters minutes apart count as twice',
    s => s.replace("  var ASL_DBL_MS = 1500;",
                   "  var ASL_DBL_MS = 99999999;")],
  ['slide-editors-harness.js', 'a zero-width space stops a line reading as empty',
    s => s.replace("    var t = String(blockText == null ? '' : blockText).replace(/\\u200B|\\u00a0/g, '').trim();",
                   "    var t = String(blockText == null ? '' : blockText).trim();")],
  ['slide-editors-harness.js', 'a typed letter between two Enters still counts as twice',
    s => s.replace("        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey) { _aslEnterAt = 0; return; }",
                   "        if (e.key !== 'Enter') return;")],
  ['slide-editors-harness.js', 'the split stops at the cursor and strands the rest of the line',
    s => s.replace("        tail.setEnd(block, block.childNodes.length);",
                   "        tail.setEnd(range.startContainer, range.startOffset);")],
  ['slide-editors-harness.js', 'a cursor at the start of a line leaves a blank line behind',
    s => s.replace("        if (!head.toString().length && !head.cloneContents().querySelector('img, br')) {",
                   "        if (false) {")],
  ['slide-editors-harness.js', 'the sentinel is asked for with styleWithCSS left as Bold set it',
    s => s.replace("  try { wasCss = document.queryCommandState('styleWithCSS'); } catch (e) {}\r\n  try { document.execCommand('styleWithCSS', false, false); } catch (e) {}",
                   "  try { wasCss = document.queryCommandState('styleWithCSS'); } catch (e) {}")],
  ['slide-editors-harness.js', 'clearing a size unwraps without lifting out of the span it sits in',
    s => s.replace("    window.lhcFontSizeLift(font, editor);",
                   "")],
  ['slide-editors-harness.js', 'clearing leaves the inner spans their own size',
    s => s.replace("      if (el.style) el.style.removeProperty('font-size');",
                   "")],
  ['slide-editors-harness.js', 'the rewritten words are not re-selected, so the next press lands nowhere',
    s => s.replace("    r.setStartBefore(kept[0]);",
                   "    r.setStartBefore(editor);")],
  ['slide-editors-harness.js', 'Custom size writes the sentinel string onto the words',
    s => s.replace("    if (size === '__custom') { _lcdAskSize(); return; }",
                   "")],
  ['slide-editors-harness.js', 'Default size writes the word default as a px value',
    s => s.replace("    _lcdSetSize(size === '__default' ? '' : size);",
                   "    _lcdSetSize(size);")],
  ['slide-editors-harness.js', 'a nonsense custom size is written onto the slide',
    s => s.replace("      if (!px || px < 6 || px > 200) { showToast('Give a size between 6 and 200', 'error'); return; }",
                   "")],
  ['slide-editors-harness.js', 'the All Slides Default button sets a size instead of clearing one',
    s => s.replace("        window.lhcFontSizeCmd(aslEditor, '');",
                   "        window.lhcFontSizeCmd(aslEditor, '16px');")],
  ['slide-editors-harness.js', 'the All Slides window loses the LCD palette and renders colourless',
    s => s.replace("  .lcd-editor-pop,\r\n  #woAllSlidesModal {",
                   "  .lcd-editor-pop {")],
  ['slide-editors-harness.js', 'the All Slides window goes back to being anchored to its trigger',
    s => s.replace("    modal.style.display = 'flex';\r\n    setTimeout(function() { var e = $('woAllSlidesEditor');",
                   "    modal.style.display = 'block';\r\n    setTimeout(function() { var e = $('woAllSlidesEditor');")],
  ['phone-background-harness.js', 'the phone door is shown on a desk too, costing the console a row',
    s => s.replace("  @media (min-width: 769px) {\r\n    #worshipOrderView.lcd-mode #lcdSlideBgBtn { display: none; }\r\n  }",
                   "")],
  ['phone-background-harness.js', 'the Background door opens the window with no slide chosen',
    s => s.replace("    if (!box || !box.isConnected) { showToast('Tap a slide first, then set its background', 'info'); return; }",
                   "")],
  ['rail-drag-harness.js', 'a finger never gets to drag, only to scroll',
    s => s.replace("    if (_lcdPtr.touch) _lcdPtr.holdTimer = setTimeout(_lcdPtrArm, _LCD_HOLD_MS);",
                   "")],
  ['rail-drag-harness.js', 'the hold is so long nobody waits for it',
    s => s.replace("  var _LCD_HOLD_MS = 380;",
                   "  var _LCD_HOLD_MS = 2600;")],
  ['rail-drag-harness.js', 'a finger that scrolls the rail picks a row up instead',
    s => s.replace("      if (_lcdPtr.touch) { if (dx > 10 || dy > 10) _lcdPtrReset(); return; }",
                   "")],
  ['rail-drag-harness.js', 'a mouse has to be held as long as a finger',
    s => s.replace("      if (dx > 5 || dy > 5) _lcdPtrArm();",
                   "")],
  ['rail-drag-harness.js', 'a second finger starts a second drag',
    s => s.replace("    if (_lcdPtr) return;                      // a second finger\r\n    if (e.pointerType === 'mouse' && e.button !== 0) return;",
                   "    if (e.pointerType === 'mouse' && e.button !== 0) return;")],
  ['rail-drag-harness.js', 'a right-click picks a row up',
    s => s.replace("    if (_lcdPtr) return;                      // a second finger\r\n    if (e.pointerType === 'mouse' && e.button !== 0) return;",
                   "    if (_lcdPtr) return;                      // a second finger")],
  ['rail-drag-harness.js', 'a part takes every row after it, into the next subsection',
    s => s.replace("      : ['lcd-rail-part', 'lcd-rail-item-group', 'lcd-rail-scr-group', 'lcd-rail-ppt-group',\r\n         'lcd-rail-section-header', 'lcd-rail-addslide-row'];",
                   "      : ['lcd-rail-addslide-row'];")],
  ['rail-drag-harness.js', 'a section stops at the first subsection, so it moves almost empty',
    s => s.replace("      ? ['lcd-rail-section-header']",
                   "      ? ['lcd-rail-item-group']")],
  ['rail-drag-harness.js', 'a plain reorder asks the operator to confirm it, every time',
    s => s.replace("    if (!toSec || toSec === _lcdDragItem.sec) return null;",
                   "    if (!toSec) return null;")],
  ['rail-drag-harness.js', 'a subsection changes section with no question asked',
    s => s.replace("    if (p.kind !== 'item' || !_lcdDragItem || !t || !t.closest) return null;",
                   "    return null;\r\n    if (p.kind !== 'item' || !_lcdDragItem || !t || !t.closest) return null;")],
  ['rail-drag-harness.js', 'the question does not say which sections',
    s => s.replace("                      _lcdSectionName(_lcdDragItem.sec) + ' to ' + _lcdSectionName(toSec) + '.' };",
                   "                      'another section.' };")],
  ['rail-drag-harness.js', 'a drop let go off the rail still reaches the apply',
    s => s.replace("    if (p.kind === 'item' && c('#lcdCompactRail')) _lcdItemRailDrop(ev);",
                   "    if (p.kind === 'item') _lcdItemRailDrop(ev);")],
  ['rail-drag-harness.js', 'the blocking touchmove is added when the drag arms, too late to cancel',
    s => s.replace("      if (row.__lcdPtrTouch) return;\r\n      row.__lcdPtrTouch = true;",
                   "      if (row.__lcdPtrTouch) return;\r\n      row.__lcdPtrTouch = true;\r\n      if (!_lcdPtr) return;")],
  ['rail-drag-harness.js', "a subsection heading keeps the browser's own drag, beside the pointer one",
    s => s.replace("      (_drag ? ' data-item-kind=\"' + kind +",
                   "      (_drag ? ' draggable=\"true\" data-item-kind=\"' + kind +")],
  ['rail-drag-harness.js', 'the pointer layer is bound again on every render',
    s => s.replace("    if (rail.__lcdPtrBound) return;\r\n    rail.__lcdPtrBound = true;",
                   "")],
  ['rail-drag-harness.js', 'a drag that ends on a row also projects that slide',
    s => s.replace("    rail.addEventListener('click', _lcdPtrEatClick, true);",
                   "")],
  ['rail-drag-harness.js', 'the chip writes a section\'s name as HTML',
    s => s.replace("                     escapeHtml(_lcdPtrName(_lcdPtr.kind, _lcdPtr.el));",
                   "                     _lcdPtrName(_lcdPtr.kind, _lcdPtr.el);")],
  ['rail-drag-harness.js', 'the chip sits under the pointer, so the drag has no target',
    s => s.replace("    chip.style.left = Math.min(window.innerWidth - chip.offsetWidth - 8, _lcdPtr.x + 16) + 'px';",
                   "    chip.style.left = _lcdPtr.x + 'px';")],
  ['liturgy-book-log-harness.js', 'nothing says where a change was made, so every log file reads alike',
    s => s.replace("        var where = _ologWhere();",
                   "")],
  ['liturgy-book-log-harness.js', 'a change of surface is filed under the one before it',
    s => s.replace("    if (where !== undefined && (sit.where || '') !== (where || '')) return 'new';",
                   "")],
  ['phone-background-harness.js', 'a slide that has been drawn again is still used as the target',
    s => s.replace("    if (!box || !box.isConnected) { showToast('Tap a slide first, then set its background', 'info'); return; }",
                   "    if (!box) { showToast('Tap a slide first, then set its background', 'info'); return; }")],
  ['phone-background-harness.js', 'the window never says which slide it is about',
    s => s.replace("    _bgSayWhichSlide();\r\n    loadBackgrounds();",
                   "    loadBackgrounds();")],
  ['phone-background-harness.js', 'the line names a slide even when none is chosen',
    s => s.replace("    if (!box || !box.isConnected) { el.style.display = 'none'; el.textContent = ''; return; }",
                   "")],
  ['phone-background-harness.js', 'a slide not found among its siblings is printed as slide 0',
    s => s.replace("    el.textContent = 'For ' + (name || 'the chosen slide') + (pos ? (' \\u00b7 slide ' + pos) : '');",
                   "    el.textContent = 'For ' + (name || 'the chosen slide') + ' \\u00b7 slide ' + pos;")],
  ['phone-background-harness.js', 'the slide row runs off the side of a phone again',
    s => s.replace("    max-width: 100%;\r\n  }\r\n  .lcd-slide-nav-btn {",
                   "  }\r\n  .lcd-slide-nav-btn {")],
  ['phone-background-harness.js', 'a picture another device added arrives with no address to draw',
    s => s.replace("                data: rowb.type === 'document' ? '' : rowb.url,",
                   "                data: '',")],
  ['phone-background-harness.js', 'a picture another device added never repaints the library',
    s => s.replace("          if (added > 0) { renderBackgroundLibrary(); _lcdRenderMediaTray(); }",
                   "")],
  ['lcd-editor-popup-harness.js', 'the tray is served last again, and falls below the fold',
    s => s.replace("    var tray = Math.min(trayWant, Math.max(LCD_TRAY_FLOOR, Math.round(avail * 0.42)));\r\n    var rowBudget = Math.round(avail - tray);",
                   "    var tray = Math.min(trayWant, Math.max(LCD_TRAY_FLOOR, Math.round(avail * 0.42)));\r\n    var rowBudget = Math.round(avail - Math.min(trayWant, LCD_TRAY_FLOOR));")],
  ['lcd-pptx-harness.js', 'a document is looked for under the field names it is NOT stored with',
    s => s.replace("    var url = bg.cloudUrl || bg.url ||\r\n      (typeof bg.data === 'string' && bg.data.indexOf('http') === 0 ? bg.data : '');\r\n    return { url: url, path: bg.storagePath || bg.path || '' };",
                   "    var url = bg.cloudUrl || (typeof bg.data === 'string' && bg.data.indexOf('http') === 0 ? bg.data : '');\r\n    return { url: url, path: bg.storagePath || '' };")],
  ['lcd-pptx-harness.js', 'a base64 picture is pushed whole into the shared index',
    s => s.replace("    if (!where.path && (!where.url || where.url.indexOf('http') !== 0)) return;", "")],
  ['lcd-pptx-harness.js', 'the drawer is dropped, so a shared deck lands in Backgrounds',
    s => s.replace("        ? Object.assign({ category: _lcdItemCategory(bg) }, row)", "        ? Object.assign({}, row)")],
  ['lcd-pptx-harness.js', 'a Supabase without the category column shares nothing at all',
    s => s.replace("            _bgCatColumn = false;\r\n            send(false);\r\n            return;\r\n", "")],
  ['lcd-pptx-harness.js', '...and the read gives up on the shared index entirely',
    s => s.replace("              _bgCatColumn = false;\r\n              pull(false);\r\n              return;\r\n", "")],
  ['lcd-pptx-harness.js', 'a shared deck comes back with no url, so it cannot be expanded',
    s => s.replace("                url: rowb.url,\r\n                path: rowb.storage_path,\r\n", "")],
  ['lcd-pptx-harness.js', 'adding one to the tray keeps it on that device',
    s => s.replace("      if (typeof _sbSaveBackgroundToSupabase === 'function') _sbSaveBackgroundToSupabase(rec);\r\n", "")],
  ['lcd-pptx-harness.js', 'the burger opens on Upload even when the deck is already in the folder',
    s => s.replace("    switchSlidesTab(_woSlidesFolderItems().length ? 'folder' : 'upload');", "    switchSlidesTab('upload');")],
  ['lcd-pptx-harness.js', 'the folder offers a file it has no stored copy of',
    s => s.replace("      return !!_bgShared(b).url;", "      return true;")],
  ['lcd-pptx-harness.js', 'importing the same deck twice fills the folder with copies',
    s => s.replace("    if (already) return;\r\n", "")],
  ['lcd-pptx-harness.js', 'a photo imported into a section is filed as a presentation',
    s => s.replace("    if (!/\\.(pptx?|pdf|docx?|key|odp)$/i.test(fileName)) return;   // a picture or a video is not a presentation", "")],
  ['lcd-pptx-harness.js', 'the slide goes back inside the barrier, and loses its edges to the clip',
    s => s.replace("      '    _showProjSlide(data.data);' +", "      '    content.innerHTML = \"<img src=\\\"\" + data.data + \"\\\">\";' +")],
  ['lcd-pptx-harness.js', 'a text slide leaves the deck on the wall underneath it',
    s => s.replace("      '  } else if (data.type === \"text\") {' +\r\n      '    _hideProjSlide();' +", "      '  } else if (data.type === \"text\") {' +")],
  ['lcd-pptx-harness.js', 'a background change mid-deck wipes the slide off the wall',
    s => s.replace("      '  } else if (data.type === \"videoBackground\") {' +", "      '  } else if (data.type === \"videoBackground\") {' +\r\n      '    _hideProjSlide();' +")],
  ['lcd-pptx-harness.js', 'pages go back to a fixed 2x, soft on a 1080p projector',
    s => s.replace("    return Math.max(1.5, Math.min(4, targetPx / pageWidthPt));", "    return 2;")],
  ['lcd-pptx-harness.js', 'a tiny page asks for a canvas of any size at all',
    s => s.replace("    return Math.max(1.5, Math.min(4, targetPx / pageWidthPt));", "    return Math.max(1.5, targetPx / pageWidthPt);")],
  ['lcd-pptx-harness.js', 'every page starts at once again, one canvas each, all held',
    s => s.replace("        for (var _p = 0; _p < Math.min(_LCD_PAGE_POOL, totalPages); _p++) _renderNext();",
                   "        for (var _p = 1; _p <= totalPages; _p++) _renderNext();")],
  ['lcd-pptx-harness.js', 'the canvas is held until the whole deck has finished',
    s => s.replace("              canvas.width = canvas.height = 0;\r\n", "")],
  ['lcd-pptx-harness.js', 'one unreadable page strands the import on its progress bar',
    s => s.replace("          }).catch(function(e) {\r\n            console.warn('[PPT] page ' + pn + ' failed to render:', e);", "          }).catch(function(e) {\r\n            return;\r\n            console.warn('[PPT] page ' + pn + ' failed to render:', e);")],
  ['lcd-editor-popup-harness.js', 'the window loses the LCD palette, and renders transparent over the console',
    s => s.replace('  .lcd-editor-pop,\r\n  #woAllSlidesModal {\r\n    --lcd-ivory:',
                   '  #woAllSlidesModal {\r\n    --lcd-ivory:')],
  ['lcd-editor-popup-harness.js', 'the projection takes the whole column again and pushes the tray off the screen',
    s => s.replace('    var screen = Math.max(LCD_MIN_SCREEN_H, rowBudget - boxChrome);',
                   '    var screen = screenH;')],
  ['lcd-editor-popup-harness.js', 'the tray is handed whatever the row leaves, which is nothing',
    s => s.replace('    var tray = Math.min(trayWant, Math.max(LCD_TRAY_FLOOR, Math.round(avail * 0.42)));',
                   '    var tray = Math.max(0, Math.min(trayWant, avail - (boxChrome + LCD_MIN_SCREEN_H)));')],
  ['lcd-editor-popup-harness.js', 'the stylesheet keeps the old floor, so the +5px lands in the script alone',
    s => s.replace('margin-top: var(--lcd-space-3); min-height: 145px; }',
                   'margin-top: var(--lcd-space-3); min-height: 140px; }')],
  ['lcd-editor-popup-harness.js', 'a drag out of the window counts as a click away and shuts it mid-edit',
    s => s.replace("if (!e || !e.target || e.target.id !== 'lcdEditorPop' || !_lcdPopDownOnBd) { _lcdPopDownOnBd = false; return; }",
                   "if (!e || !e.target || e.target.id !== 'lcdEditorPop') { _lcdPopDownOnBd = false; return; }")],
  ['lcd-editor-popup-harness.js', 'closing the window stops asking about words it is holding',
    s => s.replace("    if (!force && !_lcdDraftGuard(function() { lcdCloseEditorPop(true); })) return;\r\n", '')],
  ['lcd-editor-popup-harness.js', 'a refused save still closes the window, dropping the words with it',
    s => s.replace('    if (_lcdApplySlideEdit() === false) return;\r\n    lcdCloseEditorPop(true);',
                   '    _lcdApplySlideEdit();\r\n    lcdCloseEditorPop(true);')],
  ['lcd-editor-popup-harness.js', 'a touch screen loses its way in -- there is no dblclick on a phone',
    s => s.replace("    var _tapAt = 0, _tapX = 0, _tapY = 0;\r\n    document.addEventListener('touchend'",
                   "    var _tapAt = 0, _tapX = 0, _tapY = 0;\r\n    (function(){})('touchend'")],
  ['lcd-editor-popup-harness.js', 'the item heading forgets which item it is, so only the first is reachable',
    s => s.replace('rowsHtml += _lcdBuildItemGroupRow(\'liturgy\', litTitle, _litBoxes.length, liturgyId, sectionId);',
                   'rowsHtml += _lcdBuildItemGroupRow(\'liturgy\', litTitle, _litBoxes.length);')],
  ['lcd-editor-popup-harness.js', 'a section id goes into an inline handler unescaped (gotcha 47)',
    s => s.replace("WO.lcdSectionAllSlides(\\\'\' + escapeJsArg(sectionId) + \'\\\')",
                   "WO.lcdSectionAllSlides(\\\'\' + sectionId + \'\\\')")],
  ['lcd-editor-popup-harness.js', 'a slide the editor cannot touch leaves the window open over it',
    s => s.replace('    if (!_lcdEditorAvailable) lcdCloseEditorPop(true);\r\n', '')],
  ['lcd-editor-popup-harness.js', 'Barrier goes back behind the editor window nobody has opened',
    s => s.replace('<button class="wo-barrier-btn" id="woBarrierBtn" onclick="WO.openBarrierEditor()"',
                   '<button class="wo-barrier-btn" id="woBarrierBtnX" onclick="WO.openBarrierEditor()"')],
  ['lcd-rail-parts-harness.js', 'the rows show the item title again instead of the words',
    s => s.replace('var _words = lines.slice(0, 2).join(\'   /   \');', 'var _words = \'\';')],
  ['lcd-rail-parts-harness.js', 'a liturgy heading is dropped on the next load',
    s => s.replace('                if (slide.header) _lcdWriteSlideHeader(slideBox, slide.header);\r\n', '')],
  ['lcd-rail-parts-harness.js', 'Cancel on the heading prompt clears the heading instead',
    s => s.replace('      if (v === null || v === undefined) return;   // Cancel, which is not \"clear\"', '')],
  ['lcd-rail-parts-harness.js', 'pre-chorus is swallowed by chorus again',
    s => s.replace('if (h.indexOf(\'pre-chorus\') >= 0 || h.indexOf(\'prechorus\') >= 0 || h.indexOf(\'pre chorus\') >= 0) return \'prechorus\';',
                   'if (h.indexOf(\'zzz\') >= 0) return \'prechorus\';')],
  ['lcd-rail-parts-harness.js', 'labelling a slide snaps the rail back to the projecting slide',
    s => s.replace('      _lcdRailHoldScroll();\r\n      _lcdWriteSlideHeader(box, t);', '      _lcdWriteSlideHeader(box, t);')],
  ['lcd-rail-parts-harness.js', 'the held position is put back once, so a later rebuild still moves it',
    s => s.replace('[0, 60, 150, 320, 700, 1100].forEach', '[0].forEach')],
  ['lcd-rail-parts-harness.js', 'the watcher is held off for one reveal instead of a window',
    s => s.replace('        if (Date.now() < _lcdSkipRevealUntil) return;\r\n', '')],
  ['lcd-rail-parts-harness.js', 'the bridge loses the colour edge that ties its slides to its heading',
    s => s.replace('  .lcd-rail-slide-row[data-part=\"bridge\"]::before    { background: #9573d6; }\r\n', '')],
  // The rail's title rows in black, and All Slides on the console itself
  // (2026-11-09). The part badges stay coloured -- the operator was asked
  // and chose that -- and All Slides stays OUT of the controls row, which
  // has 27px of its 517 left and would spend 44px of the projection.
  ['lcd-rail-parts-harness.js', 'the section band goes back to cream',
    s => s.replace('    background: #13161b;\r\n', '')],
  ['lcd-rail-parts-harness.js', 'the song and liturgy name rows go back to cream',
    s => s.replace('    background: #1b1f26;\r\n', '')],
  ['lcd-rail-parts-harness.js', 'the VERSE badge is dragged into the black with them',
    s => s.replace('.lcd-rail-part[data-part=\"verse\"]     { background: #e0ecfd;',
                   '.lcd-rail-part[data-part=\"verse\"]     { background: #13161b;')],
  ['lcd-rail-parts-harness.js', 'All Slides is taken off the console again',
    s => s.replace('<button class=\"lcd-slide-nav-btn lcd-allslides-btn\" id=\"lcdAllSlidesToolBtn\"', '<button class=\"lcd-slide-nav-btn\" id=\"lcdGone\"')],
  ['lcd-rail-parts-harness.js', 'All Slides takes Project\'s blue, so the live button has a twin',
    s => s.replace('background: #1d4ed8; border-color: #1d4ed8; color: #fff;',
                   'background: #0066ff; border-color: #0066ff; color: #fff;')],
  // Projected words wrap instead of shrinking (2026-11-10). The height test
  // stays -- a wall has nothing to scroll -- and max-width is what lets
  // overflow-wrap act at all on a flex item in a centred flex container.
  ['projection-text-wrap-harness.js', 'a long line shrinks the whole slide again',
    s => s.replace("'  while (textEl.scrollHeight > maxH && fs > 1.2) {' +",
                   "'  var maxW = content ? content.offsetWidth - 4 : window.innerWidth - 80;' +\r\n      '  while ((textEl.scrollHeight > maxH || textEl.scrollWidth > maxW) && fs > 1.2) {' +")],
  ['projection-text-wrap-harness.js', 'a slide taller than the screen keeps its size and loses its last lines',
    s => s.replace("'  while (textEl.scrollHeight > maxH && fs > 1.2) {' +",
                   "'  while (false && fs > 1.2) {' +")],
  ['projection-text-wrap-harness.js', 'the projected text loses its width cap, so a long word runs off both edges',
    s => s.replace("font-size: 6.5vw; line-height: 1.6; max-width: 100%;", "font-size: 6.5vw; line-height: 1.6;")],
  ['projection-text-wrap-harness.js', 'a word with no space in it stops breaking',
    s => s.replace("max-width: 100%; white-space: pre-wrap; overflow-wrap: break-word;", "max-width: 100%; white-space: pre-wrap;")],
  ['projection-text-wrap-harness.js', 'the presenter view stops wrapping at the safe zone',
    s => s.replace("    textEl.style.maxWidth = Math.round(maxW) + 'px';\r\n", '')],
  // 125px on the projector, and nothing of the app's own on a screen the
  // room can see (2026-11-10). 6.5vw is 124.8px at 1920 and one stop of the
  // existing slider; the fullscreen rule needs !important to beat
  // .wofs-filmstrip's own display:flex.
  ['projection-text-wrap-harness.js', 'the projected words drop back to 5vw, two thirds of what was asked',
    s => s.replace("'.projection-text { font-size: 6.5vw;", "'.projection-text { font-size: 5vw;")],
  ['projection-text-wrap-harness.js', 'the projection window falls back to the old size when nothing is stored',
    s => s.replace("'  var fs = s.fontSize || 6.5;' +", "'  var fs = s.fontSize || 5;' +")],
  ['projection-text-wrap-harness.js', 'the Text settings dialog still starts at 5vw',
    s => s.replace('    fontSize: 6.5,', '    fontSize: 5,')],
  ['projection-text-wrap-harness.js', 'the arrows stay on the wall when the view goes full screen',
    s => s.replace('  .wo-fullscreen-overlay:fullscreen .wofs-nav-btn,\r\n', '')],
  ['projection-text-wrap-harness.js', 'the filmstrip is hidden without !important, so its display:flex wins',
    s => s.replace('    display: none !important;\r\n  }\r\n  /* ...and the pointer',
                   '    display: none;\r\n  }\r\n  /* ...and the pointer')],
  ['projection-text-wrap-harness.js', 'the mouse pointer is left sitting on the wall',
    s => s.replace('  .wo-fullscreen-overlay:-webkit-full-screen { cursor: none; }', '')],
  // The parts a reader plays or sings follow their name (drawer_prefs). A
  // phone that changed hands must not carry one person's parts into the
  // next person's row, which would then follow THEM to every device; a tick
  // that is not kept with the name is the bug this replaced; and a name's
  // read that comes back after another name was given must change nothing.
  ['songbook-layers-harness.js', 'a handed-on phone carries one person\'s parts into another\'s name',
    s => s.replace("var mode = (of && of !== key) ? 'theirs' : !of ? 'join' :", "var mode = !of ? 'join' :")],
  ['songbook-layers-harness.js', 'a part ticked under Layers stays on the device only',
    s => s.replace('    _sbmPrefsTicked(p, i === -1);\r\n', '')],
  ['songbook-layers-harness.js', 'a name read after another name was given still lands',
    s => s.replace('      if (!opts.keep && gen !== _sbmPrefsGen) return null;\r\n', '')],
  // A change on one phone reaches the others: the name's parts win unless
  // the device holds a change not saved yet. Joined instead, a part unticked
  // on one phone comes back from the other; without the marker, a change
  // whose save failed is lost to the name's older parts; without the tick
  // count, a read that left before a tick undoes it.
  ['songbook-layers-harness.js', 'a part unticked on one phone comes back from the other',
    s => s.replace("(dirty || saved == null) ? 'mine' : 'saved';", "'join';")],
  ['songbook-layers-harness.js', 'a change not saved yet is overwritten by the name\'s older parts',
    s => s.replace('var dirty = _sbmPartsDirty(me.key) || ticks !== _sbmPrefsTicks;', 'var dirty = false;')],
  ['songbook-layers-harness.js', 'a read that left before a tick undoes it',
    s => s.replace('var dirty = _sbmPartsDirty(me.key) || ticks !== _sbmPrefsTicks;', 'var dirty = _sbmPartsDirty(me.key);')],
  ['songbook-versions-harness.js', 'a version moved with its song reads as changed',
    s => s.replace('    if (_sbVerHasChords(w.lyrics) && _sbVerSung(w.lyrics, s) === _sbVerSung(v.lyrics, sv)) return { key: false, words: false };\r\n', '')],
  // Going back to Standard writes versionId '' over the stored one; a sync
  // that only ever writes a version keeps the old one, and the reload undoes
  // the choice.
  ['songbook-versions-harness.js', 'going back to Standard is never synced',
    s => s.replace("(snap.versionId || (base.customizations && base.customizations.versionId)) ? { versionId: snap.versionId || '' } : {}",
                   'snap.versionId ? { versionId: snap.versionId } : {}')],
  ['songbook-versions-harness.js', 'a link to one song opens the book at its index',
    s => s.replace("        try { localStorage.setItem('lhc_sbm_song_' + _deepSb.replace(/^(order|sb)-/, ''), _deepSbSong); } catch (e) {}\r\n", '')],
  // The reading view as asked for on 2026-11-07. A key moved on another
  // device reached this one and was never drawn; a 0 arriving for a copy
  // never moved must not be announced as a new key; other people's private
  // drawings show only when switched on. (The floater's case went with it,
  // 2026-12-12, gotcha 153.)
  ['songbook-reading-view-harness.js', 'a key moved elsewhere is not drawn until something else redraws',
    s => s.replace('    _sbmRemoteRedraw(patches);\r\n', '')],
  ['songbook-reading-view-harness.js', 'every copy never moved is announced as a key change',
    s => s.replace('if (inc.transposeSteps !== (parseInt(song.transposeSteps, 10) || 0)) p.key = true;', 'p.key = true;')],
  ['songbook-layers-harness.js', 'everybody\'s private drawings show to everyone',
    s => s.replace('if (owner && m.shared === false) return !!(privOn && privOn[owner]);', 'if (owner && m.shared === false) return true;')],
  ['songbook-reading-view-harness.js', 'the Drawings tile keeps the count from before the drawings were read',
    s => s.replace('        _sbmPhoneMarks(null);\r\n        _sbmDrawingsTileCount();\r\n', '        _sbmPhoneMarks(null);\r\n')],
  // The second pass the same day: a double-tap on the words draws, the song
  // view's score no longer edits a line in place, and a take plays from
  // wherever its timeline was set, never past its end.
  ['songbook-reading-view-harness.js', 'a double-tap on the words does nothing',
    s => s.replace('    if (!modal || !root) return;\r\n    _sbmDblBind(root);\r\n', '    if (!modal || !root) return;\r\n')],
  // Hold to draw, double-tap to edit, the editor dressed as the songbook
  // (2026-11-11, gotcha 86).
  ['songbook-hold-edit-harness.js', 'a double-click draws again instead of editing',
    s => s.replace("var c = _sbmDblCard(e.target); if (c) _sbmDblEdit(e, c); });", "var c = _sbmDblCard(e.target); if (c) _sbmHoldDraw(); });")],
  ['songbook-hold-edit-harness.js', 'the pen comes out after half a second, not two',
    s => s.replace('var _SBM_HOLD_DRAW_MS = 2000, _SBM_HOLD_RING_MS = 450;', 'var _SBM_HOLD_DRAW_MS = 500, _SBM_HOLD_RING_MS = 450;')],
  ['songbook-hold-edit-harness.js', 'a finger let go before the pen picks no line',
    s => s.replace('if (up && H.ringOn && H.pick) return _sbmXpPick(H.card, H.target);', 'if (false) return _sbmXpPick(H.card, H.target);')],
  ['songbook-hold-edit-harness.js', 'a save stores the chords in the key they were shown in',
    s => s.replace("if (O && O.steps) lyrics = _sbNpMap(O.shown, O.stored, String(lyrics == null ? '' : lyrics).split('\\n'), O.steps).join('\\n');", '')],
  ['songbook-hold-edit-harness.js', 'the Songbook\'s editor looks like the song form\'s',
    s => s.replace("    modal.classList.add('lyrics-editor-modal--sb');\r\n", '')],
  ['songbook-hold-edit-harness.js', 'a double-tap opens the editor at its top, not the line tapped',
    s => s.replace('      if (at && at.line != null) _sbLyrGoTo(richEditor, _sbLyrLineFor(given ? null : _sbmLinesOf(s), storedLines, at.line), at.col || 0);\r\n', '')],
  // The phone's choir label above its line (2026-11-11, gotcha 87).
  ['choir-chord-sheet-harness.js', 'a phone\'s label floats beside the words again',
    s => s.replace('  display: block; float: none; position: static; flex: none; box-sizing: border-box;\r\n', '  float: left; position: static; flex: none; box-sizing: border-box;\r\n')],
  ['choir-chord-sheet-harness.js', 'the words under a label keep room for the recorder',
    s => s.replace('#sbmRoot:not(.sbm--wide) .sbm-score .vl-score .vl-ln:not(.vl-ln--same) > .vl-body::before { content: none; }\r\n', '')],
  // Set up choir parts for the medley and for everyone; one set of chords
  // (2026-11-11, gotcha 89).
  ['songbook-choir-setup-harness.js', 'Set up leaves the rest of the medley without parts',
    s => s.replace('    (md ? md.songs : []).forEach(function(id) {', '    ([]).forEach(function(id) {')],
  ['songbook-choir-setup-harness.js', 'the other devices are never told the parts are there',
    s => s.replace('      _sbmLiveSend();\r\n      _sbmChoirAnnounce(bases);\r\n', '      _sbmLiveSend();\r\n')],
  ['songbook-choir-setup-harness.js', 'the choir score reads the library song\'s chords again',
    s => s.replace('      _sbChoirChordWords(song),\r\n', "      (song.lyrics || ''),\r\n")],
  ['songbook-choir-setup-harness.js', 'a chord from the choir side goes to the library while the copy has its own words',
    s => s.replace("    if (song && String(song.customLyrics || '').trim() && songOrderSections.indexOf(song) !== -1) {", '    if (false) {')],
  // The choir pad: Edit goes straight to it, parts in brackets on their own
  // lines, touching lines sing together (2026-11-12, gotcha 91).
  ['songbook-choir-pad-harness.js', 'a part\'s name no longer holds for the lines under it',
    s => s.replace("      if (fw.kind === 'part') { cur = fw.part; continue; }", "      if (fw.kind === 'part') { continue; }")],
  ['songbook-choir-pad-harness.js', 'a new section keeps the part from the section before',
    s => s.replace("      if (fw.kind === 'sec') { out.push(fw.name ? '[' + fw.name + ']' : ''); cur = 'both'; continue; }", "      if (fw.kind === 'sec') { out.push(fw.name ? '[' + fw.name + ']' : ''); continue; }")],
  ['songbook-choir-pad-harness.js', 'a new name in brackets is taken for a section',
    s => s.replace('      if (_SB_CP_SEC.test(name)) return null;', '      if (true) return null;')],
  ['songbook-choir-pad-harness.js', 'Edit in Choir opens the Edit Parts page again',
    s => s.replace("    _sbOverviewOpen(_sbBaseSongId(song), song.id, song.title || '', null, null, typeof anchor === 'string' ? anchor : '');", '    _sbmEdOpen({ base: _sbBaseSongId(song) });')],
  ['songbook-choir-pad-harness.js', 'a medley\'s next song in Choir opens the song in front',
    s => s.replace("      if (card.querySelector('.sbm-score')) { _sbmStopPlayer(); _sbOverviewOpen(_sbBaseSongId(song), song.id, song.title || '', null, null, anchor); }", "      if (card.querySelector('.sbm-score')) { sbmEditParts(anchor); }")],
  ['songbook-choir-pad-harness.js', 'an untouched chord off the lead line is reported as having nowhere to sit',
    s => s.replace('    return out.concat(typed.filter(function(c) { return !isLead(c) && !asShown(c); })', '    return out.concat(typed.filter(function(c) { return !isLead(c); })')],
  ['songbook-choir-pad-harness.js', 'Keep editing on the unsaved-changes toast throws the changes away',
    s => s.replace("      if (v === 'discard') _sbmPadClose();\r\n      else if (v === 'save') sbmPadSave();", "      if (v !== 'save') _sbmPadClose();\r\n      else if (v === 'save') sbmPadSave();")],
  ['songbook-choir-pad-harness.js', 'Esc on the unsaved-changes toast discards',
    s => s.replace("e.stopImmediatePropagation(); e.preventDefault(); done('keep'); } };", "e.stopImmediatePropagation(); e.preventDefault(); done('discard'); } };")],
  // The choir pad's review fixes (2026-11-12).
  ['songbook-choir-pad-harness.js', 'the pad\'s chords are matched by their words again',
    s => s.replace("    var byM = chords.some(function(c) { return typeof c.m === 'number' && c.m > -1; });", '    var byM = false;')],
  ['songbook-choir-pad-harness.js', 'a chord line taken away on the pad stays in the words',
    s => s.replace('    if (pair) sL.forEach(function(x, i) { if (!used[i] && x.words) out.push(', '    if (false) sL.forEach(function(x, i) { if (!used[i] && x.words) out.push(')],
  ['songbook-choir-pad-harness.js', 'chords left as shown under edited words are moved back through the key',
    s => s.replace('      var chord = (p && p.pass < 2) ? tL[p.i].chord : back(c.chord);', '      var chord = (p && p.pass < 1) ? tL[p.i].chord : back(c.chord);')],
  ['songbook-choir-pad-harness.js', '+ Chords puts a gap inside a moment sung together',
    s => s.replace("    for (var u = 0; u < w; u++) if (info[u].kind === 'words' && info[u].m === info[w].m) {", "    for (var u = 0; u < 0; u++) if (info[u].kind === 'words' && info[u].m === info[w].m) {")],
  ['songbook-choir-pad-harness.js', 'a part\'s line ending in a bracket is taken for a section',
    s => s.replace('      var sec = /^\\s*\\[([^\\[\\]]+)\\]\\s*$/.exec(line);', '      var sec = /^\\s*\\[(.+)\\]\\s*$/.exec(line);')],
  // Songbook <-> LCD / Builder (review, 2026-11-12, gotcha 93).
  ['songbook-lcd-builder-harness.js', 'a chord-only change re-splits the slides again',
    s => s.replace('    if (before != null && _sbProjectionWords(before) === now) return false;\r\n', '')],
  ['songbook-lcd-builder-harness.js', 'a song drawn in from elsewhere takes the wall again',
    s => s.replace('    if (firstSlideBox && !noSelect) {\r\n      selectSlideBox(firstSlideBox);', '    if (firstSlideBox) {\r\n      selectSlideBox(firstSlideBox);')],
  ['songbook-lcd-builder-harness.js', 'another device\'s words are only drawn, not taken',
    s => s.replace("        if (typeof inc.customLyrics === 'string' && inc.customLyrics !== (song.customLyrics || '')) {", '        if (false) {')],
  ['songbook-lcd-builder-harness.js', 'a version\'s words never reach the slides',
    s => s.replace('    _sbSlidesFollow(song, before);\r\n  }\r\n  function _sbVerSetKey(song, want) {', '  }\r\n  function _sbVerSetKey(song, want) {')],
  ['songbook-lcd-builder-harness.js', 'a song inserted after a medley\'s song goes into it',
    s => s.replace('      if (md && md.medley.songs.length) afterSong = _lbdSong(', '      if (false) afterSong = _lbdSong(')],
  // The songs-library and songbook data-loss fixes (review, 2026-11-12, gotcha 92).
  ['songs-data-loss-harness.js', 'the Edit Song form writes the whole row again',
    s => s.replace('    SBQ_SONGS.updateForm(songData, { openedLyrics: _asmOpenedLyrics }).then(function(result) {', '    SBQ_SONGS.update(songData).then(function(result) {')],
  ['songs-data-loss-harness.js', 'the form writes the choir parts flag it never knew',
    s => s.replace("    SBQ_SONGS.FORM_COLUMNS.forEach(function(k) { patch[k] = row[k]; });", "    Object.keys(row).forEach(function(k) { if (k !== 'id') patch[k] = row[k]; });")],
  ['songs-data-loss-harness.js', 'the appearance controls replace the whole style',
    s => s.replace("  currentDisplayStyle = Object.assign({}, (currentDisplayStyle && typeof currentDisplayStyle === 'object') ? currentDisplayStyle : {},\r\n    { lyricFont: lf,", "  currentDisplayStyle = Object.assign({}, {},\r\n    { lyricFont: lf,")],
  ['songs-data-loss-harness.js', 'a standalone book forgets its Choir / Lyrics view on save',
    s => s.replace("          choirView:               s.choirView || ''\r\n", "          noView:                  ''\r\n")],
  ['songs-data-loss-harness.js', 'the shared-link Songbook keeps the last order\'s liturgy',
    s => s.replace("        window.serviceSectionItems = _scr.serviceSectionItems;\r\n", '')],
  ['songs-data-loss-harness.js', 'Add choir parts seeds over parts already there',
    s => s.replace('    if (rows && rows.length) {\r\n      _lpVoiceLineCache[song.id] = rows;', '    if (false) {\r\n      _lpVoiceLineCache[song.id] = rows;')],
  // The review's four larger follow-ups (2026-11-12, gotcha 94).
  ['songbook-followups-harness.js', 'a template key this device never changed is written back over the stored one',
    s => s.replace('      else if (J(L[k]) !== J(base[k])) v = L[k];', '      else if (true) v = L[k];')],
  ['songbook-followups-harness.js', 'the save reads what is stored and writes its own anyway',
    s => s.replace('      row.template = m.template;\r\n', '')],
  ['songbook-followups-harness.js', 'a redrawn song loses its slides\' backgrounds again',
    s => s.replace("      if (ni < 0 && e.item) { var j = byItem[e.item + '#' + e.nth]; if (j != null) ni = j; }\r\n", '')],
  ['songbook-followups-harness.js', 'another device\'s change leaves the backgrounds where the redraw put them',
    s => s.replace('    if (_bgSnap) _lcdRestoreAllBgs(_bgSnap);\r\n', '')],
  ['songbook-followups-harness.js', 'a song taken out in the Songbook is not a step the builder\'s Undo knows',
    s => s.replace('      _woSongsChange(function() {\r\n        songOrderSections = songOrderSections.filter(function(s) { return s.id !== baseSongId; });\r\n        _woUserClearedTypes.song = true;\r\n      });',
                   '      songOrderSections = songOrderSections.filter(function(s) { return s.id !== baseSongId; });\r\n      _woUserClearedTypes.song = true;')],
  ['songbook-followups-harness.js', 'a song deleted from the library drops out of a standalone songbook again',
    s => s.replace('          if (!libLoaded) return null;\r\n          song = {', '          return null;\r\n          song = {')],
  // The smaller leftovers of the review (2026-11-13, gotcha 95).
  ['songbook-live-harness.js', 'the poll compares the order\'s time with this device\'s clock again',
    s => s.replace("    if (t === seen) return 'same';", "    if (t <= seen) return 'same';")],
  ['songbook-live-harness.js', 'this device\'s own save is taken for another device\'s',
    s => s.replace("    return own ? 'own' : 'new';", "    return 'new';")],
  ['songbook-small-fixes-harness.js', '"set up on another device" is said twice again',
    s => s.replace('    bases = (bases || []).filter(function(b) { return b && !(_sbmChoirGotAt[b] && now - _sbmChoirGotAt[b] < 60000); });', '    bases = (bases || []).filter(Boolean);')],
  ['songbook-small-fixes-harness.js', 'a read that failed keeps the next check from trying again',
    s => s.replace('      bases.forEach(function(b) { delete _sbmChoirGotAt[b]; });   // the next check may try again\r\n', '')],
  ['songbook-small-fixes-harness.js', 'the era chosen in the form is dropped again',
    s => s.replace('    if (era) out.era = era; else delete out.era;', '    delete out.era;')],
  ['songbook-small-fixes-harness.js', 'words left as the form opened them are written over the stored ones',
    s => s.replace('    if (untouched) delete patch.lyrics;\r\n', '')],
  ['songbook-small-fixes-harness.js', 'words changed in the form and elsewhere: one change is lost',
    s => s.replace("      if (cols.indexOf('lyrics') !== -1 && !SBQ_SONGS.sameWords(d.lyrics, opened) && !SBQ_SONGS.sameWords(d.lyrics, row.lyrics)) {", '      if (false) {')],
  ['songbook-small-fixes-harness.js', 'the library\'s lyrics save writes without looking at what is stored',
    s => s.replace('      if (r && !r.error && r.data && !SBQ_SONGS.sameWords(r.data.lyrics, openedOn) && !SBQ_SONGS.sameWords(r.data.lyrics, lyrics)) {', '      if (false) {')],
  ['songbook-small-fixes-harness.js', 'the library\'s parts save no longer checks what the editor opened on',
    s => s.replace('{ openSig: STATE._lpEditSig }', '{}')],
  ['songbook-small-fixes-harness.js', 'the library\'s editor opens on a song somebody else holds',
    s => s.replace("  if (enter && W && typeof W.sbLibHold === 'function' && !W.sbLibHold(song)) { _lpAbandonPendingChoir(); return; }", "  if (enter && W && typeof W.sbLibHold === 'function') W.sbLibHold(song);")],
  // The review's tidy-ups (2026-11-13, gotcha 95).
  ['section-part-order-harness.js', 'a medley made after a section was put in order is read split',
    s => s.replace("return { songs: songs, ordered: ordered, seq: _woMixRuns(_woMixOrder(sRefs, ordered, _woSecMix(sec.id)), md) };", "return { songs: songs, ordered: ordered, seq: _woMixOrder(sRefs, ordered, _woSecMix(sec.id)) };")],
  ['review-tidy-harness.js', 'a medley is made over a song its section already sings',
    s => s.replace('      return c && c !== s;\r\n', '      return false;\r\n')],
  ['review-tidy-harness.js', 'a saved medley\'s song takes an id the standalone book already has',
    s => s.replace("      while (taken('sbsong_' + lib.id + '_' + n)) n++;\r\n", '')],
  ['review-tidy-harness.js', 'two sections of one name share a heading in the shared list again',
    s => s.replace("      var at = (r.secId ? r.secId + '|' : '') + (r.section || '');", '      var at = r.section;')],
  ['review-tidy-harness.js', 'a songbook\'s save blanks who made it again',
    s => s.replace("      createdBy:   row.created_by   || '',\r\n", '')],
  // Targeted at the SONGBOOK's copy. window.lhcAskToast grew the same swallow
  // in 2026-11-22 and sits earlier in the file, so a bare replace of the
  // addEventListener line mutated that one instead and this harness -- which
  // reads _sbmAskUnsaved -- never saw a thing.
  ['review-tidy-harness.js', 'a tap away from the unsaved toast reaches what is under it again',
    s => s.replace("if (Date.now() <= until) { ev.stopPropagation(); ev.stopImmediatePropagation(); ev.preventDefault(); } };\r\n      document.addEventListener('click', eat, true);",
                   "if (Date.now() <= until) { ev.stopPropagation(); ev.stopImmediatePropagation(); ev.preventDefault(); } };")],
  ['review-tidy-harness.js', 'the lyrics editor keeps its hold when it cannot open',
    s => s.replace('    if (!modal || !textarea) { sbLyricsEditorClosed(); return; }', '    if (!modal || !textarea) return;')],
  // The crash journal's replay by value (2026-11-13, gotcha 95).
  ['crash-journal-harness.js', 'the replay compares this device\'s clock with another\'s again',
    s => s.replace('    return pending.known.indexOf(cloudMs) !== -1 || (own || []).indexOf(cloudMs) !== -1;', '    return !(cloudMs > new Date(pending.savedAt).getTime());')],
  ['crash-journal-harness.js', 'this device\'s own later writes stop counting as its own',
    s => s.replace('    return pending.known.indexOf(cloudMs) !== -1 || (own || []).indexOf(cloudMs) !== -1;', '    return pending.known.indexOf(cloudMs) !== -1;')],
  ['crash-journal-harness.js', 'a load no longer notes the time it read',
    s => s.replace("      SBQ._noteSeenEdit(id, or.data.last_edited);\r\n", '')],
  ['crash-journal-harness.js', 'a save that lands clears the newer save\'s journal again',
    s => s.replace('_pj.payload.id === _savedOrderId && (!_pj.at || _pj.at === _saveAt)', '_pj.payload.id === _savedOrderId')],
  // A replay must add and update, never delete -- the half #455 did not cover.
  ['crash-journal-harness.js', 'the replay prunes again: _knownItems undefined reads as permission to delete',
    s => s.replace("      SBQ._knownItems[payload.id] = SBQ._knownItems[payload.id] || {};\r\n", '')],
  ['crash-journal-harness.js', 'it throws away what a load in this session had already recorded',
    s => s.replace("SBQ._knownItems[payload.id] = SBQ._knownItems[payload.id] || {};", "SBQ._knownItems[payload.id] = {};")],
  ['crash-journal-harness.js', 'the replay inherits a dead screen\'s permission to empty the order',
    s => s.replace("      delete payload.allowEmptyItems;\r\n      delete payload.allowClearTypes;\r\n", '')],
  ['crash-journal-harness.js', 'own stamps are not kept on the device for the next boot',
    s => s.replace("      localStorage.setItem('lhc_order_own_edits', JSON.stringify(kept));\r\n", '')],
  ['songbook-small-fixes-harness.js', 'a Songbook editor closing lets the library\'s hold of the song go',
    s => s.replace(' || _sbLyricsEditBase === base || _sbLibEditBase === base) return;', ' || _sbLyricsEditBase === base) return;')],
  ['songbook-choir-pad-harness.js', 'the pad is saved with the old reader',
    s => s.replace('    var split = o.read ? o.read(fullText, _sbmIsChord(), o.parts) : _sbmPadSplit(fullText, _sbmIsChord(), o.parts);', '    var split = _sbmPadSplit(fullText, _sbmIsChord(), o.parts);')],
  ['songbook-reading-view-harness.js', 'the song view still edits a choir line on a double-click',
    s => s.replace("if (window.lhcVoiceEdit && !page.closest('#sbmRoot')) {", 'if (window.lhcVoiceEdit) {')],
  ['songbook-reading-view-harness.js', 'a time set while paused is forgotten when the take plays',
    s => s.replace('if (done || (!a.paused && a.readyState >= 2)) { try { a.currentTime = t; } catch (e) {} }', 'if (!a.paused && a.readyState >= 2) { try { a.currentTime = t; } catch (e) {} }')],
  ['songbook-reading-view-harness.js', 'ten seconds on runs past the end of the take',
    s => s.replace('    return (dur > 0 && t > dur) ? dur : t;\r\n', '    return t;\r\n')],
  // The third pass: a swipe turns like a book, a zoom carries on to the
  // pages after it, and the first-time flash shows once per device.
  ['songbook-book-mode-harness.js', 'a swipe from right to left goes back a page again',
    s => s.replace('            if (dx < 0) sbFsNext();\r\n', '            if (dx > 0) sbFsNext();\r\n')],
  ['songbook-book-mode-harness.js', 'a zoom stays on the page it was set on',
    s => s.replace('    for (var i = idx; i >= 0; i--) {\r\n      var z = map ? map[i] : undefined;', '    for (var i = idx; i >= idx; i--) {\r\n      var z = map ? map[i] : undefined;')],
  // (The first-time flash went with the redesign, 2026-12-12, gotcha 153;
  // its cases went with it.)
  // The coach marks (the same day): the recordings sheet's, and the two
  // minutes before the drawing one, counted only while the book is in front.
  ['songbook-coach-harness.js', 'the recordings sheet opens with no coach mark',
    s => s.replace('    setTimeout(_sbmCoachRecord, 80);\r\n', '')],
  ['songbook-coach-harness.js', 'time in another tab counts toward the ten seconds',
    s => s.replace('    if (document.hidden || !_sbmBookOpen() || !_sbmActive()) return;\r\n    _sbmCoachClock.ms', '    _sbmCoachClock.ms')],
  ['songbook-coach-harness.js', 'a coach mark shows twice while the app stays open',
    s => s.replace('    _sbmCoachSeen[key] = true;\r\n', '')],
  // The drawing hint (2026-11-08): ten seconds in, once on the device, and
  // only with the song's words in sight to point at.
  // (The floater went with the redesign, 2026-12-12, gotcha 153; its cases
  // went with it.)
  // The tips again (2026-11-08): replayed from More, the hint after the card.
  ['songbook-coach-harness.js', 'Show the tips again plays the card and stops',
    s => s.replace('if (_sbmCoachDrawAt()) { _sbmCoachDraw(true); _sbmReplayRecall(); return; }', 'if (_sbmCoachDrawAt()) { return; }')],
  ['songbook-coach-harness.js', 'the drawing hint shows again every time the app is opened',
    s => s.replace("var _SBM_COACH_ONCE = { draw: 'lhc_sbm_draw_hint_seen_v2', recall: 'lhc_sbm_recall_hint_v1', recallPick: 'lhc_sbm_recall_pick_v1' };", "var _SBM_COACH_ONCE = { recall: 'lhc_sbm_recall_hint_v1', recallPick: 'lhc_sbm_recall_pick_v1' };")],
  ['songbook-coach-harness.js', 'the drawing hint waits two minutes again',
    s => s.replace('var _SBM_DRAW_HINT_AFTER = 10000;', 'var _SBM_DRAW_HINT_AFTER = 120000;')],
  ['songbook-coach-harness.js', 'the drawing hint shows with the words out of sight',
    s => s.replace(" || _sbmMarksOk !== true || !_sbmCoachDrawAt()) return;", ' || _sbmMarksOk !== true) return;')],
  // Loading a whole liturgy from a past service (2026-11-08): never a
  // songbook's pseudo-order, never that day's sermon slides, and only into
  // an order of the kind it was made for.
  ['builder-load-liturgy-harness.js', 'a songbook is listed as a past service',
    s => s.replace("return o && o.id && !/^standalone_/.test(o.id) && !(currentOrderData && o.id === currentOrderData.id);", "return o && o.id && !(currentOrderData && o.id === currentOrderData.id);")],
  ['builder-load-liturgy-harness.js', 'a past service brings its sermon slides along',
    s => s.replace("return it && /^(liturgy|content|scripture)$/.test(it.itemType || '');", "return it && /^(liturgy|content|scripture|slides)$/.test(it.itemType || '');")],
  // Readings that skip verses (2026-11-11): a cut-short one is seen, only a
  // whole passage replaces it, and a past order is never touched.
  ['reading-pieces-harness.js', 'a missing piece goes unseen',
    s => s.replace("var miss = pieces.filter(function(p) { return !nums[String(p.verse)]; });", "var miss = [];")],
  ['reading-pieces-harness.js', 'a fetch numbered some other way replaces the reading',
    s => s.replace("if (p && !p.error && p.text && _woReadingWhole(ref, p.text)) got.push(", "if (p && !p.error && p.text && !_woReadingGaps(ref, p.text).length) got.push(")],
  ['reading-pieces-harness.js', 'a past order\'s readings are fetched again',
    s => s.replace("if (_woMendDone[order.id] || !_woOrderIsUpcoming(order)) return Promise.resolve(0);", "if (_woMendDone[order.id]) return Promise.resolve(0);")],
  // The library as folders (2026-11-13): browsing makes no year folder, the
  // view-only rows edit nothing, a year folder holds the unfiled-year things.
  ['liturgy-library-harness.js', 'browsing the library seeds a year folder again',
    s => s.replace("if (_occFoldersLoaded && _occOnScreen && _occOnScreen.style.display !== 'none' &&", "if (_occFoldersLoaded && (true || _occOnScreen) &&")],
  ['liturgy-library-harness.js', "a shared folder's rows carry an Edit button",
    s => s.replace("return '<div class=\"lfv-row\">' +", "return '<div class=\"lfv-row\"><button onclick=\"LiturgyModule.lfEdit(1)\">Edit</button>' +")],
  ['liturgy-library-harness.js', 'a year folder drops the things filed under no year',
    s => s.replace("return i && i.occasionId === occId && (!yearId || i.occasionFolderId === yearId || !i.occasionFolderId);", "return i && i.occasionId === occId && (!yearId || i.occasionFolderId === yearId);")],
  ['liturgy-library-harness.js', 'the library stays on screen under the Readings page',
    s => s.replace("  function selectOccasion(occasionId) {\r\n    _lfHide();", "  function selectOccasion(occasionId) {")],
  // The Prayer of the Day (2026-11-13): a noted order keeps its own words,
  // a new bulletin does not carry last week's prayer, an old prayer's second
  // slide does not survive, and a past order is never given one.
  ['day-prayer-harness.js', "an order given the prayer before is given it again over the liturgist's words",
    s => s.replace("if (noted && _dpNorm(noted.text) === _dpNorm(prayer)) return 'keep';", "")],
  ['day-prayer-harness.js', "a new bulletin carries last week's prayer",
    s => s.replace("d.prayer = ''; d.prayerDoc = '';", "")],
  ['day-prayer-harness.js', "the old prayer's second slide survives",
    s => s.replace("return keep.concat([first], parts.slice(1));", "return keep.concat([first], parts.slice(1), old.slice(h + 1));")],
  ['day-prayer-harness.js', 'a past order is given the prayer',
    s => s.replace("if (_woAutoPrayerDone[key] || !_woOrderIsUpcoming(o)) return;", "if (_woAutoPrayerDone[key]) return;")],
  // Dragging a section (2026-11-11): the numbers follow the drag, a finger
  // that moves first scrolls, the phone shows its grip, the songs follow.
  ['builder-section-drag-harness.js', 'the numbers stay put while a section is dragged',
    s => s.replace('nextSibling);\r\n    _lbdDragNumber(d);\r\n  }', 'nextSibling);\r\n  }')],
  ['builder-section-drag-harness.js', 'a finger scrolling the page picks up the heading',
    s => s.replace('    if (d.hold && !d.armed) {\r\n', '    if (false) {\r\n')],
  ['builder-section-drag-harness.js', 'the phone hides the heading\'s grip again',
    s => s.replace('.lbw--sm .lbw-tb[data-act="sec-up"], .lbw--sm .lbw-tb[data-act="sec-down"],', '.lbw--sm .lbw-h .lbw-grip,\r\n.lbw--sm .lbw-tb[data-act="sec-up"], .lbw--sm .lbw-tb[data-act="sec-down"],')],
  ['builder-section-drag-harness.js', 'a dropped section leaves the songs in the old order',
    s => s.replace('      lay.splice(after ? to + 1 : to, 0, moved);\r\n      _lbdSortSongsByService();\r\n', '      lay.splice(after ? to + 1 : to, 0, moved);\r\n')],
  // The phone's bar, the songbook's font, the master copy (2026-11-09).
  ['phone-bar-font-master-harness.js', 'the phone\'s bar loses its Save',
    s => s.replace("      '<button type=\"button\" class=\"lbw-mb lbw-mb-s lbw-mb-act\" data-act=\"save-liturgy\" aria-label=\"Save This Liturgy\" title=\"Save This Liturgy\"><i class=\"fa-solid fa-floppy-disk\" aria-hidden=\"true\"></i></button>' +\r\n", '')],
  // The builder as a document (2026-11-20): small buttons and the Liturgy
  // Book big, a double-tap opens a part, a + between sections, the intro once.
  ['builder-word-bar-harness.js', 'the phone\'s bar loses its Liturgy Book',
    s => s.replace("        '<i class=\"fa-solid fa-book-bookmark\" aria-hidden=\"true\"></i><span>Liturgy Book</span></button>' +\r\n      '<button type=\"button\" class=\"lbw-mb lbw-mb-s lbw-mb-act\" data-act=\"share-link\"", "        '</button>' +\r\n      '<button type=\"button\" class=\"lbw-mb lbw-mb-s lbw-mb-act\" data-act=\"share-link\"")],
  ['builder-word-bar-harness.js', 'a double-tap on the words opens All Slides instead of selecting a word',
    s => s.replace("button, a, input, select, textarea, [data-field=\"slide\"], [data-field=\"content-text\"], .lbw-note, .lbw-margin", "button, a, input, select, textarea, .lbw-note, .lbw-margin")],
  ['builder-word-bar-harness.js', 'a section added between two goes to the end',
    s => s.replace("      var idx = (typeof at === 'number' && at >= 0 && at <= lay.length) ? at : lay.length;\r\n      lay.splice(idx, 0, { id: id, title: title || 'New Section', serviceSectionId: '' });", "      lay.push({ id: id, title: title || 'New Section', serviceSectionId: '' });")],
  ['builder-word-bar-harness.js', 'the intro plays every time the builder opens',
    s => s.replace("    try { localStorage.setItem(_LBD_BOOK_INTRO_KEY, '1'); } catch (e) {}\r\n", '')],
  // The Liturgy Book as a document (2026-11-20): reflowed zoom, Enter for a
  // new slide, edits as Undo steps, full screen read only until a hold.
  ['liturgy-book-doc-harness.js', 'the book is an A4 page shrunk to the screen again',
    s => s.replace("wrap.style.zoom = String(_lb2Zoom);", "wrap.style.transform = 'scale(' + _lb2Zoom + ')';")],
  ['liturgy-book-doc-harness.js', 'Shift+Enter is only a line break again',
    s => s.replace("    if (!_lb2Split(el)) document.execCommand('insertLineBreak');", "    document.execCommand('insertLineBreak');")],
  ['liturgy-book-doc-harness.js', 'plain Enter at a slide\'s end is a new slide on a desk again',
    s => s.replace("if (!(_lbdTouchKeys() && _lb2CaretAt(el, 'end') && _lb2Split(el)))", "if (!(_lb2CaretAt(el, 'end') && _lb2Split(el)))")],
  ['liturgy-book-doc-harness.js', 'a song in the book shows nothing of its words',
    s => s.replace("'\">' + _lb2SongWordsHtml(song, _sView) + '</div>';", "'\">' + '</div>';")],
  ['liturgy-book-doc-harness.js', 'a song\'s Lyrics are shown in its own key, not the key sung',
    s => s.replace("    if (steps) html = _sbTransposeHtml(html, steps);\r\n    return '<div class=\"lb2-song-lyrics'", "    return '<div class=\"lb2-song-lyrics'")],
  ['liturgy-book-doc-harness.js', 'Choir is offered for a song with no parts',
    s => s.replace("var sid = escapeJsArg(song.id || ''), choir = _sbSongHasChoir(song);", "var sid = escapeJsArg(song.id || ''), choir = true;")],
  ['liturgy-book-doc-harness.js', 'closing the Songbook no longer brings the book back',
    s => s.replace("    // Opened from the Liturgy Book: back to the book.\r\n    _lb2AfterSongbook();", "")],
  // A choir moment that is one run of a longer lyric line (2026-11-24).
  ['voice-lines-harness.js', 'a moment that is part of a lyric line matches nothing again',
    s => s.replace("      if (run) { if (cursor) cursor.at = j + 1; return V._chordRun(index[j], { from: 0, lo: 0 }, run, cursor, part); }", "")],
  ['songbook-choir-pad-harness.js', 'chords over a run are saved as the whole line\'s chord line',
    s => s.replace("      lyrics = V.withChordAt(lyrics, hit, next);", "      lyrics = V.withChord(lyrics, hit.lyricAt, hit.chordAt, next);")],
  ['songbook-choir-pad-harness.js', 'a run\'s chord line taken away takes the whole line\'s chords',
    s => s.replace("        lyrics = V.withChordAt(lyrics, h, '');", "        lyrics = V.withChord(lyrics, h.lyricAt, h.chordAt, '');")],
  ['voice-lines-harness.js', 'a run of a nearer line beats a line ahead the words match exactly',
    s => s.replace("      if (V._sameWords(want, index[i].lyric)) {", "      var rr = V._wordsRun(index[i].lyric, 0, want); if (rr && !V._sameWords(want, index[i].lyric)) { if (cursor) cursor.at = i + 1; return V._chordRun(index[i], { from: 0, lo: 0 }, rr, cursor, part); } if (V._sameWords(want, index[i].lyric)) {")],
  ['voice-lines-harness.js', '"peace" is taken for the start of "peaceful"',
    s => s.replace("    if (/[a-z0-9]/i.test(nx) || (/['\\u2019]/.test(nx) && /[a-z]/i.test(s.charAt(end + 1)))) return null;", "")],
  ['voice-lines-harness.js', 'a chord over the space before a word goes to the word before',
    s => s.replace("    var last = run.next >= line.length, to = last ? null : run.cut;", "    var last = run.next >= line.length, to = last ? null : run.next;")],
  ['songbook-choir-pad-harness.js', 'the printed page\'s chord editor writes a run over the whole chord line',
    s => s.replace("        var mine = window.lhcVoiceLines.withChordAt(cw.lyrics || '', at, next);", "        var mine = window.lhcVoiceLines.withChord(cw.lyrics || '', lyricAt, chordAt, next);")],
  // Chords for a choir moment the lyrics do not have (2026-11-24).
  ['voice-lines-harness.js', 'a moment the lyrics do not have takes no chords again',
    s => s.replace("      return { lyric: want, chord: String(index.extra[key] || ''), lyricAt: -1, chordAt: -1, extra: key };", "      return null;")],
  ['songbook-choir-pad-harness.js', 'chords typed over a line the lyrics do not have are dropped',
    s => s.replace("      if (hit.extra != null) { if (cur !== next) keep(hit.extra, next); return; }", "      if (hit.extra != null) { orphans.push(want); return; }")],
  ['songbook-choir-pad-harness.js', "such a line's chord line taken away keeps its chords",
    s => s.replace("        if (h.extra != null) { keep(h.extra, ''); break; }", "")],
  ['songbook-choir-pad-harness.js', "the kept chords are written whole over another device's",
    s => s.replace("      Object.keys(patch || {}).forEach(function(k) { if (patch[k]) m[k] = patch[k]; else delete m[k]; });", "      m = Object.assign({}, patch);")],
  ['songbook-choir-pad-harness.js', 'the score is not handed the kept chords',
    s => s.replace("      _sbChoirOnly(_sbBaseSongId(song)));", "      null);")],
  ['voice-lines-harness.js', 'the same words twice in a section share one set of kept chords',
    s => s.replace("    seen[base] = (seen[base] || 0) + 1;", "    seen[base] = 1;")],
  ['voice-lines-harness.js', 'a kept-chords row offers + chords where a save could not land',
    s => s.replace("    if (choirOnly) editable = false;", "")],
  // A medley's following songs record on their lines (2026-11-24).
  ['songbook-step-harness.js', "a medley's following songs are drawn with no microphones again",
    s => s.replace("        var score = _sbChoirBodyHtml(s, true, !wide);", "        var score = _sbChoirBodyHtml(s, false, !wide);")],
  ['songbook-step-harness.js', "a following song's microphones are not bound when the song in front shows words",
    s => s.replace("    if ((showScore || root.querySelector('.sbm-score--follow')) && typeof sbBindChoirRecorders === 'function') sbBindChoirRecorders();", "    if (showScore && typeof sbBindChoirRecorders === 'function') sbBindChoirRecorders();")],
  // Parts dragged within their section (2026-11-27, gotcha 121).
  ['builder-section-drag-harness.js', 'a part\'s grip drags its whole section instead',
    s => s.replace("    if (eg) { _lbdElDown(e, eg); return; }", "")],
  ['builder-section-drag-harness.js', 'a part dragged in its section goes back where it was',
    s => s.replace("    return _lbdChange(function() { return _lbdSecApplyRefs(secId, refs1, key) ? undefined : false; });", "    return _lbdChange(function() { return _lbdSecApplyRefs(secId, refs0, key) ? undefined : false; });")],
  ['builder-section-drag-harness.js', 'a reading in a template slot can be dragged away from its slot',
    s => s.replace("    var dragA = slotLabel ? '' : ' data-drag=\"item\"', grip = slotLabel ? '' : _lbdElGrip();", "    var dragA = ' data-drag=\"item\"', grip = _lbdElGrip();")],
  ['builder-section-drag-harness.js', 'the page redraws under a part being dragged',
    s => s.replace("    if ((_lbdPD && _lbdPD.on) || (_lbdED && _lbdED.on) || (_lbdOvP && _lbdOvP.on) || _lbdOvD) return;", "    if ((_lbdPD && _lbdPD.on) || (_lbdOvP && _lbdOvP.on) || _lbdOvD) return;")],
  // Parts dragged into another section (2026-11-27, gotcha 121).
  ['builder-section-drag-harness.js', 'a song dragged into another section lands last, not where it was let go',
    s => s.replace("      _lbdSecApplyRefs(toSec, there, 'song:' + id);", "      _lbdSecApplyRefs(toSec, null, 'song:' + id);")],
  ['builder-section-drag-harness.js', 'a song is dragged into a section that already sings it',
    s => s.replace("is already sung in ' + title + '.', 'info'); return null; }", "is already sung in ' + title + '.', 'info'); }")],
  ['builder-section-drag-harness.js', 'a liturgy dragged to another section keeps an id naming the old one',
    s => s.replace("      if (it.itemType === 'liturgy') { it.id = newId; _lbdNoteCleared(from, it.sourceId); }", "")],
  ['builder-section-drag-harness.js', 'an empty section opens room as the finger passes, and the page shifts under it',
    s => s.replace("    var onHead = !others.length || !!(hb && d.y >= hb.top && d.y <= hb.bottom);", "    var onHead = !body || !!(hb && d.y >= hb.top && d.y <= hb.bottom);")],
  ['builder-section-drag-harness.js', 'a finger past the last section, or in a gap, is held over the first section instead',
    s => s.replace("      if (dd < dist) { dist = dd; best = i; }", "")],
  // Songs re-homed when a liturgy is loaded over them (2026-11-27, gotcha 51).
  ['builder-load-liturgy-harness.js', 'Load re-homes songs only for Use from the Library again',
    s => s.replace("      var sameTpl = more.special ? oldType === (more.fromType || 'traditional') : true;", "      var sameTpl = more.special ? oldType === (more.fromType || 'traditional') : true; if (!more.special) return;")],
  ['builder-load-liturgy-harness.js', 'a song re-homed into a section that already sings it makes two copies there',
    s => s.replace("          if (n && !keep && sg.songId && songOrderSections.some(function(o) {", "          if (false && songOrderSections.some(function(o) {")],
  ['builder-load-liturgy-harness.js', 'songs left in no section are not said in the toast',
    s => s.replace("    var strandNote = stranded ?", "    var strandNote = false ?")],
  // Songs that wait for the liturgy (2026-12-04, gotcha 130).
  ['songs-waiting-harness.js', 'a song placed later makes a second copy instead of placing the waiting one',
    s => s.replace("    var existing = _woWaitCopy(libSong.id, list) || _woSongCopyIn(libSong.id, '', list);", "    var existing = _woSongCopyIn(libSong.id, '', list);")],
  ['songs-waiting-harness.js', 'a song moved to wait is not marked as taken out, so the save puts it back',
    s => s.replace("      _woSongsTakenOutOfSections[m.id] = true;", "")],
  ['songs-waiting-harness.js', 'a song the service already has is added again to wait',
    s => s.replace("    var have = _woSongCopyIn(libSong.id, '', list);", "    var have = null;")],
  ['songs-waiting-harness.js', 'a liturgy loaded over waiting songs does not say they still wait',
    s => s.replace("        if (!was.length) { waited++; how[sg.id] = 'waited'; return; }", "        if (!was.length) return;")],
  ['songs-waiting-harness.js', 'a liturgy coming in replaces the service notes the team typed',
    s => s.replace("      tpl0.serviceNotes = _svlNotesMerge(tpl0.serviceNotes, tpl0.serviceNotesFrom, d.serviceNotes);", "      tpl0.serviceNotes = d.serviceNotes || '';")],
  ['songs-waiting-harness.js', 'the Songbook adds a song chosen as Not decided yet into a section',
    s => s.replace("    var entry = wait ? _woAddSongWaiting(lib) : _woAddSongToSection(secId, lib);", "    var entry = _woAddSongToSection(secId, lib);")],
  ['songs-waiting-harness.js', 'the Builder sends a song to wait without its medley',
    s => s.replace("    var members = (md ? md.medley.songs : [s.id]).map(_lbdSong).filter(Boolean);", "    var members = [s];")],
  ['songs-waiting-harness.js', 'the Songbook does not say a waiting song is Not decided yet',
    s => s.replace("    return 'Not decided yet';", "    return l;")],
  // A PDF liturgy read as printed, the AI asked only for its outline (2026-12-04, gotcha 131).
  ['liturgy-pdf-convert-harness.js', 'a PDF goes to the AI whole again',
    s => s.replace("ext === 'pdf' ? 'pdf' : 'ai'", "'ai'")],
  ['liturgy-pdf-convert-harness.js', 'a wrapped line is never joined back',
    s => s.replace("prev.end + (word.length + 0.5) * per > right - 2", "prev.end + (word.length + 0.5) * per > right + 40")],
  ['liturgy-pdf-convert-harness.js', 'a new speaker is joined onto the line before',
    s => s.replace("!CV_PDF_SPEAKER.test(l.text) && ", "")],
  ['liturgy-pdf-convert-harness.js', 'page numbers and running heads are kept',
    s => s.replace("      if (!edge[k]) return true;", "      return true;")],
  ['liturgy-pdf-convert-harness.js', 'small capitals and their line fall apart',
    s => s.replace("if (r && Math.abs(r.y0 - it.y) <= Math.max(2, 0.42 * Math.max(r.size, size))) {", "if (r && r.y0 === it.y) {")],
  ['liturgy-pdf-convert-harness.js', 'the line spacing is read as the spacing between paragraphs',
    s => s.replace("var step = steps.length ? steps[Math.floor(steps.length / 5)] : 14;", "var step = steps.length ? steps[steps.length - 1] : 14;")],
  ['liturgy-pdf-convert-harness.js', 'a long sentence is cut once and its rest left over a slide',
    s => s.replace("    while (t.length - from > max) {", "    if (t.length - from > max) {")],
  ['liturgy-pdf-convert-harness.js', 'space above a paragraph no longer starts a slide',
    s => s.replace("      if (k && p.gap && !carry) flush();", "")],
  ['liturgy-pdf-convert-harness.js', 'what the outline left out comes back as words',
    s => s.replace("          if (omit[k] && !(part.kind === 'song' && (!(paras[k - 1] || {}).i || (!aiOmit[k] && k === from)))) continue;", "          if (false) continue;")],
  ['liturgy-pdf-convert-harness.js', 'words the outline put nowhere are dropped',
    s => s.replace("      if (omit[k] || head[k] || owner[k]) continue;", "      continue;")],
  ['liturgy-pdf-convert-harness.js', 'a rubric left out no longer starts a new slide',
    s => s.replace("gap: !!p.gap || (w > 0 && j - all[w - 1] > 1) };", "gap: !!p.gap };")],
  ['liturgy-pdf-convert-harness.js', 'a reading in capitals is no reading',
    s => s.replace("return /^I+$/.test(m) ? m : a + b.toLowerCase();", "return m;")],
  // Each part its own section, the rubrics its note, the hymn's printed verses (2026-12-04, gotcha 131).
  ['liturgy-pdf-convert-harness.js', 'a line the Pastor says may be left out by the outline',
    s => s.replace("if (k && !said(textOf(k))) omit[k] = aiOmit[k] = 1;", "if (k) omit[k] = aiOmit[k] = 1;")],
  ['liturgy-pdf-convert-harness.js', 'a line after a rubric joins the part before it',
    s => s.replace("var host = fresh ? (words(nxt) ? nxt : words(prev) ? prev : null) : (words(prev) ? prev : words(nxt) ? nxt : null);", "var host = words(prev) ? prev : words(nxt) ? nxt : null;")],
  ['liturgy-pdf-convert-harness.js', 'a hymn whose lines the outline left out is dropped',
    s => s.replace("          if (omit[k] && !(part.kind === 'song' && (!(paras[k - 1] || {}).i || (!aiOmit[k] && k === from)))) continue;", "          if (omit[k]) continue;")],
  ['liturgy-pdf-convert-harness.js', 'the instructions for the leaders are dropped, not kept as a note',
    s => s.replace("      dst.notes.push(tm);", "")],
  ['liturgy-pdf-convert-harness.js', 'a heading naming a place is not kept as an empty section',
    s => s.replace("      var pn = omit[m0] && !head[m0] ? _cvPlaceName(textOf(m0)) : '';", "      var pn = '';")],
  ['liturgy-pdf-convert-harness.js', 'the refrain inside each verse is taken as a verse of its own',
    s => s.replace("if (hits.length === sung.length || hits.indexOf(last) !== -1) continue;", "if (hits.length === sung.length) continue;")],
  ['liturgy-pdf-convert-harness.js', 'a sung part not in the song library vanishes',
    s => s.replace("    if (!songId && st.length) {", "    if (false) {")],
  ['liturgy-pdf-convert-harness.js', 'a reading\'s section is named for its reference, not its role',
    s => s.replace("CV_READ_SEC[one.role] && _cvRefOf(title)) title = CV_READ_SEC[one.role];", "CV_READ_SEC[one.role] && _cvRefOf(title)) title = title;")],
  ['liturgy-pdf-convert-harness.js', 'a section\'s note is not saved with the liturgy',
    s => s.replace("      if (sec && String(sec.notes || '').trim()) entry.notes = String(sec.notes).trim();", "")],
  ['liturgy-pdf-convert-harness.js', 'the hymn\'s printed verses are not kept on its copy',
    s => s.replace("          if (p.lyrics) sg.customLyrics = String(p.lyrics);", "")],
  ['liturgy-pdf-convert-harness.js', 'a liturgy used gives the copy the whole song, not its printed verses',
    s => s.replace("if (sg.customLyrics) { entry.lyrics = sg.customLyrics; entry.customLyrics = sg.customLyrics; entry.hasCustomLyrics = true; }", "")],
  // A liturgy used again over the order that had its first conversion (2026-12-04, gotcha 51).
  ['builder-load-liturgy-harness.js', 'a document\'s section id counts as the same section whatever it is called',
    s => s.replace("    if (!/^wo-section-doc\\d+$/.test(String(id))) return true;", "    return true;")],
  ['builder-load-liturgy-harness.js', 'a song keeps a document\'s section by its number',
    s => s.replace("        if (was.every(function(id) { return _svlKeepsId(id, byId[id], lay); })) return;", "        if (was.every(function(id) { return ids[id]; })) return;")],
  ['builder-load-liturgy-harness.js', 'the liturgy never places a song the order already sings',
    s => s.replace("          if (secs.length) brought.push({ sg: sg, secs: secs, lib: lib });", "")],
  ['builder-load-liturgy-harness.js', 'a copy the team placed is moved to the liturgy\'s section',
    s => s.replace("        if (!copies.length || copies.some(placedIn)) return;", "        if (!copies.length) return;")],
  ['builder-load-liturgy-harness.js', 'a copy with words of its own loses them to the liturgy\'s',
    s => s.replace("        if (!b.sg.customLyrics || _svlOwnWords(e, b.lib && b.lib.lyrics)) return;", "        if (!b.sg.customLyrics) return;")],
  ['builder-load-liturgy-harness.js', 'a copy given the liturgy\'s verses keeps its old slides',
    s => s.replace("          refreshSongSlidesInOrder(e.id, _sbProjectionWords(e.lyrics), { keepLyrics: true });", "")],
  ['builder-load-liturgy-harness.js', 'a waiting copy the liturgy placed is still said to be waiting',
    s => s.replace("          if (how[m.id] === 'waited') waited--; else if (how[m.id] === 'stranded') stranded--;", "")],
  // A hymn the outline left inside a part of words (2026-12-04, gotcha 131).
  ['liturgy-pdf-convert-harness.js', 'a hymn inside a part of words stays there as slides',
    s => s.replace("          if ((tags < 2 && !song) || sung.length < 40) { w = e - 1; continue; }", "          if (true) { w = e - 1; continue; }")],
  ['liturgy-pdf-convert-harness.js', 'one verse name, with no library, makes a song',
    s => s.replace("          if ((tags < 2 && !song) || sung.length < 40) { w = e - 1; continue; }", "          if ((tags < 1 && !song) || sung.length < 40) { w = e - 1; continue; }")],
  ['liturgy-pdf-convert-harness.js', 'a creed that opens with a song\'s words becomes that song',
    s => s.replace(".length < 0.6 * all.length) song = null;", ".length < 0) song = null;")],
  ['liturgy-pdf-convert-harness.js', 'the heading after a hymn is sung with it',
    s => s.replace("            if (songTag(tz) || (headish(kz) && notSong)) run.pop(); else break;", "            break;")],
  ['liturgy-pdf-convert-harness.js', 'a bracketed rubric counts as a verse name',
    s => s.replace("    var songTag = function(t) { return !!tagOf(t) && !/^\\s*\\[/.test(t); };", "    var songTag = function(t) { return !!tagOf(t); };")],
  ['liturgy-pdf-convert-harness.js', 'the prayer under "Let us pray" can start a song',
    s => s.replace("          if (!songTag(t0) && !(CV_PDF_SPEAKER.test(t0) && !said(t0))) continue;", "          if (false) continue;")],
  ['liturgy-pdf-convert-harness.js', 'the song library is not asked for a hymn inside a part',
    s => s.replace("{ songOf: function(lines) { return _cvSongOf(lines, lib0, isCh); } }", "{}")],
  ['liturgy-pdf-convert-harness.js', 'a hymn found by its words keeps the name "Hymn"',
    s => s.replace("    if (songId && (!p.title || /^(hymn|song)$/i.test(p.title) || tagOf(p.title))) {", "    if (false) {")],
  // The 3rd Advent liturgy (2026-12-05, gotcha 131).
  ['liturgy-pdf-convert-harness.js', 'italics nobody says can be words on the wall',
    s => s.replace("    for (var r0 = 1; r0 <= n; r0++) if (rubric(r0)) omit[r0] = 1;", "")],
  ['liturgy-pdf-convert-harness.js', 'a hymn\'s italic place heading is not its own',
    s => s.replace("(part.kind === 'song' && (!(paras[k - 1] || {}).i || (!aiOmit[k] && k === from)))", "(part.kind === 'song' && !(paras[k - 1] || {}).i)")],
  ['liturgy-pdf-convert-harness.js', 'a "song" printed as prose stays a song',
    s => s.replace("        if (!ws.length || !(prose || spoken * 2 >= ws.length)) return;", "        return;")],
  ['liturgy-pdf-convert-harness.js', 'a prayer marked a song keeps its italic heading as words',
    s => s.replace("        px.idx = px.idx.filter(function(k) { if (!rubric(k)) return true; delete owner[k]; omit[k] = 1; return false; });", "")],
  ['liturgy-pdf-convert-harness.js', 'a prayer marked a song keeps the name of the heading over it',
    s => s.replace("      if (px.rename) px.title", "      if (false) px.title")],
  ['liturgy-pdf-convert-harness.js', 'a canticle named for itself is renamed',
    s => s.replace("        if (!px.title || songTag(px.title) || (placed && _cvPlaceName(px.title))) px.rename = true;", "        if (!px.title || songTag(px.title) || _cvPlaceName(px.title)) px.rename = true;")],
  ['liturgy-pdf-convert-harness.js', 'the verse name over a hymn is not the hymn\'s',
    s => s.replace("        if (part.kind === 'song') for (var kb = from - 1;", "        if (false) for (var kb = from - 1;")],
  ['liturgy-pdf-convert-harness.js', 'a verse name can be a part\'s printed heading',
    s => s.replace("!/[.!?,;:]$/.test(t) && !songTag(t);", "!/[.!?,;:]$/.test(t);")],
  ['liturgy-pdf-convert-harness.js', 'a verse name left out becomes a note',
    s => s.replace("      if (songTag(tm)) continue;", "")],
  ['liturgy-pdf-convert-harness.js', 'a bare speaker stands alone on its slide',
    s => s.replace("      if (bare(p.text) && nx && !nx.gap", "      if (false && nx && !nx.gap")],
  ['liturgy-pdf-convert-harness.js', 'a bare speaker runs on into a verse\'s name',
    s => s.replace(" && !CV_PDF_SPEAKER.test(nx.text) && !tagOf(nx.text)) { carry", " && !CV_PDF_SPEAKER.test(nx.text)) { carry")],
  ['liturgy-pdf-convert-harness.js', 'a bare speaker left out loses who prays the part',
    s => s.replace("          if (omit[ks] && !owner[ks] && !head[ks] && CV_PDF_SPEAKER.test(ts) && !said(ts)) {", "          if (false) {")],
  ['follow-roster-harness.js', 'a prayer keeps its "Let us pray …" lead-in',
    s => s.replace("    t = t.replace(/^let\\s+us\\s+pray\\s*[.\\u2026!:;,\\u2013\\u2014-]+\\s*/i, '');", "")],
  ['follow-roster-harness.js', 'a prayer that begins "Let us pray for" loses its first words',
    s => s.replace("    t = t.replace(/^let\\s+us\\s+pray\\s*[.\\u2026!:;,\\u2013\\u2014-]+\\s*/i, '');", "    t = t.replace(/^let\\s+us\\s+pray\\s*[.\\u2026!:;,\\u2013\\u2014-]*\\s*/i, '');")],
  ['liturgy-pdf-convert-harness.js', 'Announcements is no place',
    s => s.replace("|special music|announcements?)", "|special music)")],
  ['liturgy-pdf-convert-harness.js', '"&" and "and" differ in a name',
    s => s.replace(".toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ''); };", ".toLowerCase().replace(/[^a-z0-9]+/g, ''); };")],
  ['liturgy-pdf-convert-harness.js', 'a section\'s own heading is a place beside it too',
    s => s.replace("      var pn = omit[m0] && !head[m0] ? _cvPlaceName(textOf(m0)) : '';", "      var pn = omit[m0] ? _cvPlaceName(textOf(m0)) : '';")],
  // Add New Song from the Songbook's Add a song (2026-12-04, gotcha 130).
  ['songs-waiting-harness.js', 'a new song saved after the Songbook closed still goes into a service',
    s => s.replace("      if (!currentOrderData || currentOrderData.id !== orderId || !_sbmBookOpen()) {", "      if (false) {")],
  ['songs-waiting-harness.js', 'the Songbook\'s Add a song has no Add New Song',
    s => s.replace("Add New Song<small>", "<small>")],
  ['songs-waiting-harness.js', 'a new song ignores the section Sung in said and always waits',
    s => s.replace("    var secId = (document.getElementById('sbmAddSec') || {}).value || _SBM_WAIT;", "    var secId = _SBM_WAIT;")],
  ['songs-waiting-harness.js', 'the Add Song form opens without the title that was searched for',
    s => s.replace("    var title = String((document.getElementById('sbmAddQ') || {}).value || '').trim();", "    var title = '';")],
  // A read-back compared whatever order jsonb gives its keys (2026-11-27, gotcha 120).
  ['liturgy-sundays-harness.js', 'a read-back is compared key order and all again',
    s => s.replace("    return '{' + Object.keys(v).filter(function(k) { return v[k] !== undefined && typeof v[k] !== 'function'; }).sort()", "    return '{' + Object.keys(v).filter(function(k) { return v[k] !== undefined && typeof v[k] !== 'function'; })")],
  ['liturgy-sundays-harness.js', 'Convert compares its readings as text again',
    s => s.replace("        if (!window.lhcJsonSame(((r2.data[0].data || {}).readings) || [], reads)) throw", "        if (JSON.stringify(((r2.data[0].data || {}).readings) || []) !== JSON.stringify(reads)) throw")],
  ['liturgy-sundays-harness.js', 'a retry after a save that landed adds another file',
    s => s.replace("      cv.savedId = saved.id;", "")],
  ['liturgy-sundays-harness.js', 'a part\'s slides are compared as text again',
    s => s.replace("      if (!window.lhcJsonSame(w.data[0].slides || [], next)) throw", "      if (JSON.stringify(w.data[0].slides || []) !== JSON.stringify(next)) throw")],
  // The LCD's media in Storage (2026-11-26, gotcha 119).
  ['lcd-media-storage-harness.js', 'every save starts the waiting pictures uploading again',
    s => s.replace("bg.data.indexOf('data:') === 0 && !_bgMigrating[bg.id]) {", "bg.data.indexOf('data:') === 0) {")],
  ['lcd-media-storage-harness.js', 'an upload by content keeps a copy of its own after all',
    s => s.replace("  if (!(opts && opts.once)) return _lhcUploadAt(sb, file, filePath, false);", "  return _lhcUploadAt(sb, file, filePath, false);")],
  ['lcd-media-storage-harness.js', 'a file already stored is reported as a failed upload',
    s => s.replace("      if (!(once && _lhcAlreadyStored(response.error))) {", "      if (true) {")],
  ['lcd-media-storage-harness.js', 'the stale IndexedDB copy is left to upload again on the next reload',
    s => s.replace("      (kept ? deleteBackgroundFromIDB(bg.id) : saveBackgroundToIDB(bg)).catch(function() {});", "")],
  ['lcd-media-storage-harness.js', '...and loading still prefers it',
    s => s.replace("      if (mine && !b.storagePath && mine.storagePath) { out.push(mine); stale.push(b.id); }", "      if (false) {}")],
  ['lcd-media-storage-harness.js', 'a picture is shrunk to fit inside the wall, leaving a background short of covering it',
    s => s.replace("  return Math.min(1, Math.max(LHC_PROJ_W / w, LHC_PROJ_H / h));", "  return Math.min(1, Math.min(LHC_PROJ_W / w, LHC_PROJ_H / h));")],
  ['lcd-media-storage-harness.js', 'a see-through PNG is flattened into a JPEG',
    s => s.replace("        var png = /png|webp/.test(type) && _lhcHasAlpha(cx, c.width, c.height);", "        var png = false;")],
  ['lcd-media-storage-harness.js', 'a shared file is deleted without asking whether anything uses it',
    s => s.replace("  if (!_lhcIsOncePath(path)) { deleteFromSupabase(path); return Promise.resolve(true); }", "  deleteFromSupabase(path); return Promise.resolve(true);")],
  ['lcd-media-storage-harness.js', 'a deck taken out of the folder no longer deletes its shared file even when unused',
    s => s.replace("      Promise.resolve(_rowGone).then(function() { return lhcDeleteUnlessShared(_goneFile); }).catch(function() {});", "")],
  ['lcd-media-storage-harness.js', 'the same deck added to the folder twice is two tiles',
    s => s.replace("          if (same) { showToast(", "          if (false) { showToast(")],
  ['lcd-media-storage-harness.js', 'a device keeps pointing at a copy the shared index has moved off',
    s => s.replace("    if (own && own !== row.storage_path) return 'moved';", "")],
  ['lcd-media-storage-harness.js', '...or is told to and does nothing',
    s => s.replace("              else if (said === 'moved') { _bgRepoint(mine, rowb); added++; }", "")],
  // A run's chords typed past its words split the line (2026-11-24).
  ['songbook-choir-pad-harness.js', "a run's chords typed past its words are taken by the next run again",
    s => s.replace("    if (hit.to != null && V._runOverflows(cur, hit.to, chord, hit.from)) return V._runSplit(lines, hit, cur, chord);", "")],
  ['voice-lines-harness.js', "a run's chord running into the next run's first chord is not seen",
    s => s.replace("      if (st >= to || en >= next) return true;", "      if (st >= to) return true;")],
  // An upcoming order follows the Roster (2026-11-21).
  ['follow-roster-harness.js', 'a reading the Roster changed is left as it was',
    s => s.replace("      out.push({ role: role, act: 'replace', ids: ids, ref: r });", "")],
  ['follow-roster-harness.js', "'-' on the Roster leaves the reading on the LCD",
    s => s.replace("if (r === 'none') { out.push({ role: role, act: 'remove', ids: ids, ref: '' }); return; }", "if (r === 'none') return;")],
  ['follow-roster-harness.js', 'the LCD fills the first slot of its kind, not the one the banner left',
    s => s.replace("        var slot = host.children[at];", "        var slot = _emptySlotFor(b.getAttribute('data-section'), a.role);")],
  ['follow-roster-harness.js', 'the follow pulls the reading on the wall out from under the projection',
    s => s.replace("      if (sel && onAir && bs.some(function(b) { var g = groupOf(b); return g && g.contains(sel); })) return;", "")],
  ['follow-roster-harness.js', 'an open order no longer checks the Roster every half minute',
    s => s.replace("  setInterval(_woFollowTick, 30000);", "")],
  ['follow-roster-harness.js', 'the fill notes an old reading as the Roster\'s again',
    s => s.replace("return have[w.role] && _woRefKey(have[w.role]) === _woRefKey(byRole[w.role]);", "return have[w.role];")],
  ['follow-roster-harness.js', "Use leaves the liturgy's own prayer off the Readings page",
    s => s.replace("if (fp && u.prayFrom !== 'readings' && typeof SBQ_PRAYERS !== 'undefined') p = p.then(", "if (false) p = p.then(")],
  // Prayers of the Day read as written (2026-11-21).
  ['day-prayer-harness.js', 'the import goes to the AI even for a document it can read',
    s => s.replace("        if (local) return local;\r\n", "")],
  ['day-prayer-harness.js', 'January in a church year\'s document stays in the year typed',
    s => s.replace("      else if (last && mon < last - 6) year++;", "")],
  ['day-prayer-harness.js', 'the page number lands in the middle of a prayer',
    s => s.replace("if (!blank(lines[j])) words.push(norm(lines[j]));", "words.push(norm(lines[j]));")],
  ['day-prayer-harness.js', 'the alternative after "Or" runs into the first prayer',
    s => s.replace("return /^or$/i.test(t) || /^(gospel acclamation", "return /^(gospel acclamation")],
  ['liturgy-book-doc-harness.js', 'a word mended in Lyrics loses its chords',
    s => s.replace("gapT.forEach(function(t, k) { if (gapS[k]) out.push.apply(out, gapS[k].chords); out.push(t); });", "gapT.forEach(function(t) { out.push(t); });")],
  ['liturgy-book-doc-harness.js', 'a double-tap on a song\'s words no longer edits them',
    s => s.replace("        _lb2SongDouble(sw, e.clientX, e.clientY);", "        void 0;")],
  ['liturgy-book-doc-harness.js', 'the book saves over words changed on another device',
    s => s.replace("if (!now || now.lines.join('\\n') !== E.before) {", "if (false) {")],
  ['liturgy-book-doc-harness.js', 'chords typed in the key sung are stored in that key',
    s => s.replace(": _sbNpMap(E.shown, E.stored, typed, E.steps)).join", ": typed).join")],
  ['liturgy-book-doc-harness.js', 'the book has no Chords tab',
    s => s.replace("tab('chords', 'fa-guitar', 'Chords') + ", "")],
  ['liturgy-book-doc-harness.js', 'a save from the book draws the Songbook while it is hidden',
    s => s.replace("    // and a book drawn while hidden measures every page as nothing.\r\n    if (_sbmBookOpen()) renderSongbookLive();", "    // and a book drawn while hidden measures every page as nothing.\r\n    renderSongbookLive();")],
  ['liturgy-book-doc-harness.js', 'a dragged section goes before the one it was dropped after',
    s => s.replace("        : prev ? _lbdMoveSectionTo(d.id, prev.getAttribute('data-sec'), true) : false;\r\n    }\r\n    if (!moved) _lb2Rerender(true);", "        : prev ? _lbdMoveSectionTo(d.id, prev.getAttribute('data-sec'), false) : false;\r\n    }\r\n    if (!moved) _lb2Rerender(true);")],
  ['liturgy-book-doc-harness.js', 'full screen leaves the words open to a stray tap',
    s => s.replace("      document.addEventListener('mousemove', _lb2FsMouseHandler);\r\n      _lb2Lock(true);", "      document.addEventListener('mousemove', _lb2FsMouseHandler);\r\n      _lb2Lock(false);")],
  ['builder-word-bar-harness.js', 'a double-tap on a heading no longer renames it',
    s => s.replace('    if (_lbdDoubleTap(e, t) || _lbdHeadDoubleTap(e, t)) return;', '    if (_lbdDoubleTap(e, t)) return;')],
  ['builder-word-bar-harness.js', 'the arrow stops short of the Liturgy Book',
    s => s.replace("return { ang: Math.atan2(dy, dx) * 180 / Math.PI, dist: dist, stop: Math.max(0, dist - edge - 2) };", "return { ang: Math.atan2(dy, dx) * 180 / Math.PI, dist: dist, stop: Math.max(0, dist - edge - 40) };")],
  ['phone-bar-font-master-harness.js', 'a font for words moves the chords off their words',
    s => s.replace("return f.mono ? f.fam : _SBM_GRID_STACK;", "return f.fam || _SBM_GRID_STACK;")],
  ['phone-bar-font-master-harness.js', 'the master copy is overwritten whatever the answer',
    s => s.replace("        'Every new service starts from the master. Services already planned keep their own copies, and the master as it is now is kept under Past versions, where it can be put back.' }).then(function(ok) {\r\n      if (!ok) return;\r\n", "        'Every new service starts from the master. Services already planned keep their own copies, and the master as it is now is kept under Past versions, where it can be put back.' }).then(function(ok) {\r\n")],
  // Save and Load as two buttons, Templates gone (2026-11-09): Load offers
  // past services too, and Add Item's New section keeps the template tools.
  ['builder-load-liturgy-harness.js', 'Load forgets the past services',
    s => s.replace("      { label: 'Load Liturgy from Past Services…', icon: 'fa-solid fa-clock-rotate-left', run: function() { lbdServiceLiturgies('*', 'order'); } }\r\n    ]);", "    ]);")],
  ['builder-load-liturgy-harness.js', 'Add Item\'s New section loses the template sections',
    s => s.replace("full ? { label: 'New section', icon: 'fa-solid fa-heading', sub: _lbdNewSectionItems(secId) }", "full ? { label: 'New section below', icon: 'fa-solid fa-heading', run: function() { lbdAddSection(_lbdSecIndex(secId) + 1); } }")],
  ['builder-load-liturgy-harness.js', 'a contemporary liturgy loads into a traditional order',
    s => s.replace("    if (x.type !== _svlOrderType()) { showToast('That liturgy was made for another kind of service', 'info'); return; }\r\n", '')],
  // A saved liturgy's year folder in the Liturgy Library (2026-11-08): never
  // a second folder for a year that has one, a folder removed is deleted and
  // nothing else is, and a year folder lists only its year's liturgies.
  ['svl-year-folder-harness.js', 'a year that has its folder is given a twin',
    s => s.replace("var rows = r.data || [], hit = rows.filter(same)[0];", "var rows = r.data || [], hit = null;")],
  ['svl-year-folder-harness.js', 'a folder removed here is never deleted',
    s => s.replace("    _occFoldersGone[folderId] = true;\r\n", '')],
  ['svl-year-folder-harness.js', 'removing one folder deletes every folder',
    s => s.replace("sb.from('liturgy_occ_folders').delete().in('id', gone)", "sb.from('liturgy_occ_folders').delete().neq('id', 'x')")],
  // Reading a part's words in the load window (2026-11-08): one part open
  // at a time, a reading's verse numbers raised, the words escaped.
  ['svl-item-text-harness.js', 'a second part opens beside the first instead of in its place',
    s => s.replace("    ol.querySelectorAll('.svl-tx').forEach(function(b) { b.hidden = true; b.innerHTML = ''; });\r\n", '')],
  ['svl-item-text-harness.js', 'a reading\'s verse numbers are left as [10]',
    s => s.replace("texts = _svlItemTexts(it); verses = it.itemType === 'scripture';", "texts = _svlItemTexts(it); verses = false;")],
  ['svl-item-text-harness.js', 'a part\'s words go into the page unescaped',
    s => s.replace(".join('') : _lbdEsc(ln.text);", ".join('') : ln.text;")],
  ['svl-year-folder-harness.js', 'a year folder lists every year\'s liturgies',
    s => s.replace("return f ? _occSvlSorted(_occSvlInYear(occId, f.name)) : [];", "return _occSvlSorted(_occSvlRows[occId]);")],
  ['songbook-versions-harness.js', 'a shared link gains a second question mark',
    s => s.replace("    return url + (url.indexOf('?') === -1 ? '?' : '&') + key + '=' + encodeURIComponent(val);",
                   "    return url + '?' + key + '=' + encodeURIComponent(val);")],
  // The Enablers directory (enablers-calendar-harness). A duty card's dates
  // sorted as text ran "Nov 15" before "Nov 8".
  ['enablers-calendar-harness.js', 'a person\'s duties come in the order the rows happened to be in',
    s => s.replace('        .sort(function(a, b) { return a.at.t - b.at.t; })', '')],
  ['enablers-calendar-harness.js', 'the Watchnight ties with that morning\'s service',
    s => s.replace("t: Date.UTC(y, m, d) + (pm ? 1 : 0) };", "t: Date.UTC(y, m, d) };")],
  ['enablers-calendar-harness.js', 'a duty rostered to "All Teachers" is nobody\'s',
    s => s.replace(" || (w.labels || []).indexOf(lv) !== -1;", ';')],
  // wa.me's redirect turned an emoji outside the BMP into U+FFFD.
  ['enablers-calendar-harness.js', 'the WhatsApp link goes by wa.me again',
    s => s.replace("return 'https://api.whatsapp.com/send?' + (p ? 'phone=' + p + '&' : '') + 'text='", "return 'https://wa.me/' + p + '?text='")],
  ['enablers-calendar-harness.js', 'the duty card signs off with an emoji WhatsApp breaks',
    s => s.replace("      lines.push('_God bless you!_');", "      lines.push('_Blessings \\uD83D\\uDE4F_');")],
  // A phone saved must not blank the email beside it.
  ['enablers-calendar-harness.js', 'saving a phone writes the email too, blank',
    s => s.replace("        if (patch && Object.prototype.hasOwnProperty.call(patch, f)) { row[f] = String(patch[f] == null ? '' : patch[f]); fields.push(f); }",
                   "        row[f] = String(patch && patch[f] != null ? patch[f] : ''); fields.push(f);")],
  ['enablers-calendar-harness.js', 'a refused save is reported as saved',
    s => s.replace("        var stuck = got && fields.every(function(f) { return String(got[f] == null ? '' : got[f]) === row[f]; });\r\n        if (!stuck) throw new Error('The save did not go through. Please try again.');\r\n", '')
          .replace("        if (r && r.error) throw new Error(r.error.message || 'The save did not go through.');\r\n", '')],
  ['enablers-calendar-harness.js', 'a contact is written under the picker\'s spelling, making a second row',
    s => s.replace('      return hit || clean;', '      return clean;')],
  ['enablers-calendar-harness.js', 'only a PIC can add a phone or an email again',
    s => s.replace("          html += '<div class=\"en-ct-group\">' + self._enCtHtml(name, 'phone', phone) + self._enCtHtml(name, 'email', email) + '</div>';",
                   "          html += '<span>' + (phone || 'No phone saved') + '</span>';")],
  // The Songs page's search and the home cards (home-songs-search-harness).
  ['home-songs-search-harness.js', 'the list finds the letters anywhere in the title again',
    s => s.replace("      result = result.filter(function(s) { return _sfTitleStarts(s, f.q); });",
                   "      result = result.filter(function(s) { return String(s.title || '').toLowerCase().indexOf(f.q.toLowerCase()) >= 0; });")],
  ['home-songs-search-harness.js', 'a title matches wherever the letters fall in it',
    s => s.replace("    if (q) return _sfTitleKey(song && song.title).indexOf(q) === 0;", "    if (q) return _sfTitleKey(song && song.title).indexOf(q) >= 0;")],
  // (2026-12-14) The bubble that SAID what to do is a demonstration that
  // shows it; these three broke the bubble and now break that.
  ['home-songs-search-harness.js', 'the demonstration never ends by itself',
    s => s.replace("    at(6000, end);", "    at(600000, end);")],
  ['home-songs-search-harness.js', 'the card is built inside the band that clips it',
    s => s.replace("    document.body.appendChild(card);", "    field.appendChild(card);")],
  ['home-songs-search-harness.js', 'a chip opens the whole page as well as its book',
    s => s.replace("        e.stopPropagation();\r\n        var id = chip.getAttribute('data-id');", "        var id = chip.getAttribute('data-id');")],
  ['home-songs-search-harness.js', 'every order chip reads "Service - ..."',
    s => s.replace("    if ((!title || dated) && o && o.serviceDate) return String(o.serviceDate);\r\n", "")],
  ['home-songs-search-harness.js', 'the Roster card says 0 services again',
    s => s.replace("        HOME_STATE.rosterNext = results[1] || [];\r\n        _homeRosterStat();\r\n", "        HOME_STATE.rosterNext = results[1] || [];\r\n")],
  // The Songs card: the songbooks opened last, of either kind.
  ['home-songs-search-harness.js', 'opening a songbook is not remembered',
    s => s.replace("    try { _sbRememberOpened(); } catch (e) {}\r\n", '')],
  ['home-songs-search-harness.js', 'a deleted songbook stays on the card',
    s => s.replace("        if (b === null) return;\r\n", '')],
  ['home-songs-search-harness.js', 'a book opened since the last read is dropped as if deleted',
    s => s.replace("        if (b === null) return;\r\n", "        if (known && !b) return;\r\n")],
  ['home-songs-search-harness.js', 'a service\'s chip opens the order editor instead of its Songbook',
    s => s.replace("          if (typeof openSongbookFromOrder === 'function') openSongbookFromOrder(id);",
                   "          if (window.WO && window.WO.loadOrder) window.WO.loadOrder(id);")],
  ['home-songs-search-harness.js', 'opening one of My Songbooks is not remembered',
    s => s.replace("    // My Songbooks open here rather than through openSongbook().\r\n    try { _sbRememberOpened(); } catch (e) {}\r\n", '')],
  // Every WhatsApp share, not only the duty card: wa.me's redirect broke an
  // emoji outside the BMP into U+FFFD.
  ['enablers-calendar-harness.js', 'the shared WhatsApp helper goes by wa.me again',
    s => s.replace("  return 'https://api.whatsapp.com/send?text=' + encodeURIComponent(text == null ? '' : String(text));",
                   "  return 'https://wa.me/?text=' + encodeURIComponent(text == null ? '' : String(text));")],
  ['enablers-calendar-harness.js', 'one share builds its own wa.me link again',
    s => s.replace("window.open(window.lhcWhatsAppUrl(_sbSongShareText(song)), '_blank');",
                   "window.open('https://wa.me/?text=' + encodeURIComponent(_sbSongShareText(song)), '_blank');")],
  ['enablers-calendar-harness.js', 'the playlist share opens with an emoji WhatsApp breaks',
    s => s.replace("    var msg = '\\u266B *' + orderTitle + serviceDate", "    var msg = '\\uD83C\\uDFB5 *' + orderTitle + serviceDate")],
  // From the review of #397 (2026-11-07).
  ['enablers-calendar-harness.js', 'an older year\'s rows, landing late, are kept as the new year\'s',
    s => s.replace("        ]).then(function(results) {\r\n          if (loadTok !== self._enLoadTok) return;\r\n", "        ]).then(function(results) {\r\n")],
  ['enablers-calendar-harness.js', 'an old value on a PIC\'s card stops the other field being saved',
    s => s.replace("        return String(v == null ? '' : v).trim() === was.trim() ? { ok: true, value: was } : self._enCleanContact(f, v);",
                   "        return self._enCleanContact(f, v);")],
  ['enablers-calendar-harness.js', 'Send All opens its windows after a wait on the network, where they are blocked',
    s => s.replace("      if (!self._enRowsNow(STATE.rosterYear)) {", "      if (false) {")],
  ['enablers-calendar-harness.js', 'a liturgical cell that is not JSON shows its raw text, "__BLANK__" and all',
    s => s.replace("        if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }",
                   "        if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = { day: r.value }; } }")],
  ['enablers-calendar-harness.js', 'a liturgical cell is matched by its stored text, missing an ISO-dated one',
    s => s.replace("        var sv = (at && saved[at.key]) || {};", "        var sv = saved[day.dateStr] || {};")],
  // The Songbooks list's rows (home-look-harness).
  ['home-look-harness.js', 'a songbook row puts its buttons under its name again on a phone',
    s => s.replace("      .sb-list-item { flex-wrap: nowrap; gap: 10px; align-items: center; padding: 5px 10px; }",
                   "      .sb-list-item { flex-wrap: wrap; gap: 6px 12px; align-items: flex-start; padding: 10px 12px; }")],
  ['home-look-harness.js', 'a row of six buttons is not marked, and squeezes its name to nothing',
    s => s.replace("(isOrder ? '' : ' sb-list-item--many')", "''")],
  ['home-look-harness.js', 'a long name in a row of six drops under its icon',
    s => s.replace("      .sb-list-item.sb-list-item--many .sb-list-body { flex: 1 1 0; min-width: 0; }\r\n", '')],
  // A title in Chinese or Tamil is letters, not something to skip.
  ['home-songs-search-harness.js', 'a title in another script is stripped away and matches everything',
    s => s.replace("    return t.toLowerCase().replace(/\\s+/g, ' ').replace(_SF_LEAD, '');", "    return t.toLowerCase().replace(/\\s+/g, ' ').replace(/^[^a-z0-9]+/, '');")],
  // From the review of #401 (2026-11-07).
  ['home-songs-search-harness.js', 'a box of only punctuation or an emoji lists every song',
    s => s.replace("    return !raw || String((song && song.title) || '').trim().toLowerCase().indexOf(raw) === 0;", "    return true;")],
  ['home-songs-search-harness.js', 'the home cards are not drawn again once the orders are read',
    s => s.replace("      if (_hv && _hv.style.display !== 'none') renderHomeNavStats();\r\n", '')],
  ['home-songs-search-harness.js', 'a second run leaves the first one\'s timers going',
    s => s.replace("    if (_sfDemoEnd) _sfDemoEnd(true);\r\n", '')],
  ['home-songs-search-harness.js', '"Service of Lessons and Carols" is shown as a date',
    s => s.replace("    if ((!title || dated) && o && o.serviceDate) return String(o.serviceDate);", "    if ((!title || /^service\\b/i.test(title)) && o && o.serviceDate) return String(o.serviceDate);")],
  ['home-songs-search-harness.js', 'two services on one date read alike',
    s => s.replace("      if (count[it.name] < 2 || !it.type) return it;", "      return it;")],
  ['home-songs-search-harness.js', 'the phone rules size the chips\' icons again',
    s => s.replace("    .home-nav-card .home-recent-chip i { font-size: .62rem;", "    .home-recent-chip i { font-size: .62rem;")],
  // After #433: a songbook name in its row's handlers, and a narrow column.
  ['home-look-harness.js', 'a songbook name goes into its handlers escaped for HTML only, and an apostrophe ends the string',
    s => s.replace("          return escapeHtml(String(v == null ? '' : v).replace(", "          return escapeHtml(String(v == null ? '' : v)); void (String(v).replace(")],
  ['home-look-harness.js', 'on a desk a row of six squeezes its name to 60px again',
    s => s.replace("    .sb-two-col > div { container-type: inline-size; container-name: sbcol; }\r\n", '')],
  // A member's name in the Enablers directory's handlers (enablers-calendar-harness).
  ['enablers-calendar-harness.js', 'a member named O\'Neil gets buttons that do nothing again',
    s => s.replace("      return this.escapeHtml(String(v == null ? '' : v).replace(", "      return this.escapeHtml(String(v == null ? '' : v)); void (String(v).replace(")],
  ['enablers-calendar-harness.js', 'one profile button takes the name escaped for HTML only',
    s => s.replace("RosterEngine._printEnablerProfile(\\''+self._jsArg(selectedName)+'\\')", "RosterEngine._printEnablerProfile(\\''+self.escapeHtml(selectedName)+'\\')")],

  // ---------------------------------------------------------------------
  // Offline for a live service (offline-service-harness).
  //
  // This runner mutates Index.html and nothing else, so the checks that read
  // public/sw.js -- the routing table, the strategies -- have no case here.
  // They are run for real by the harness, which lifts _swRoute out of that
  // file and executes it; what is missing is a proof that those checks BITE,
  // and nothing below supplies it.
  // ---------------------------------------------------------------------
  ['offline-service-harness.js', 'createClient is bare again, so an offline boot loses every deep link',
    s => s.replace("      if (window.supabase && window.supabase.createClient) {\r\n        _db = window.supabase.createClient(SUPA_URL, SUPA_ANON);\r\n      } else {",
                   "      _db = window.supabase.createClient(SUPA_URL, SUPA_ANON);\r\n      if (false) {")],
  ['offline-service-harness.js', 'the banner is driven by navigator.onLine again',
    s => s.replace("      var off = window.LHC_Net ? LHC_Net.offline() : !navigator.onLine;",
                   "      var off = !navigator.onLine;")],
  ['offline-service-harness.js', '...and claims it is showing data it has not got',
    s => s.replace("    function _offDraw(mode) {",
                   "    function _offDraw(mode) {\r\n      offDiv.innerHTML = '<i class=\"fa-solid fa-wifi-slash\"></i> You' + String.fromCharCode(39) + 're offline';")],
  ['offline-service-harness.js', 'a dead uplink is only noticed once the device says it has no network',
    s => s.replace("      offline: function () { return reachable === false || navigator.onLine === false; },",
                   "      offline: function () { return navigator.onLine === false; },")],
  ['offline-service-harness.js', 'a refused write is counted as the internet being down',
    s => s.replace("      var watch = String(method).toUpperCase() === 'GET' &&",
                   "      var watch = true || String(method).toUpperCase() === 'GET' &&")],
  ['offline-service-harness.js', 'a failed silent autosave blanks the indicator again, so it reads as saved',
    s => s.replace("        _soSetSaveStatus('failed');\r\n        /* It does NOT tell LHC_Net",
                   "        _soSetSaveStatus('');\r\n        /* It does NOT tell LHC_Net")],
  ['offline-service-harness.js', 'the lock rebuild gives away the song it is still holding',
    s => s.replace("    _edLockChannel = null; _edLockReady = false; _edLockOrderId = null;\r\n    _edSongChannel = null; _edSongReady = false;",
                   "    _edTeardownLocks();\r\n    _edSongChannel = null; _edSongReady = false;")],
  ['offline-service-harness.js', 'a closed order leaves a relock timer rebuilding nothing for ever',
    s => s.replace("    if (!(currentOrderData && currentOrderData.id)) return;\r\n    _edRelockTimer = setTimeout", "    _edRelockTimer = setTimeout")],
  ['offline-service-harness.js', 'a deliberate teardown triggers a pointless rebuild that drops the locks',
    s => s.replace("      if (_edLockReady && _edSongReady) { _edRelockDelay = 5000; return; }\r\n", '')],
  ['offline-service-harness.js', 'a background that will not load leaves a broken image on the wall',
    s => s.replace("        el.style.background = '#000';\r\n        _lcdBgBlackOnFail(el);\r\n      }", "        el.style.background = '#000';\r\n      }")],
  ['offline-service-harness.js', '...and the guess from the network flag is back, blanking a cached one',
    s => s.replace("    m.addEventListener('error', function() {", "    if (window.LHC_Net && LHC_Net.offline()) return;\r\n    m.addEventListener('error', function() {")
          .replace("  function _lcdBgUnresolvable(background) {\r\n    if (!background) return false;", "  function _lcdBgUnresolvable(background) {\r\n    if (window.LHC_Net && LHC_Net.offline()) return true;\r\n    if (!background) return false;")],
  ['offline-service-harness.js', 'the projector stops probing its background-image, which fires no error',
    s => s.replace("      '      bgEl.setAttribute(\"data-bg\", bg.value);' +\r\n", '')],
  ['offline-service-harness.js', 'urlsIn stops walking, so a nested slide background is never downloaded',
    s => s.replace("      if (v == null || depth > 14) return;", "      if (v == null || depth > 0) return;")],
  ['offline-service-harness.js', '...or it takes the YouTube links too, filling the cache with other people\'s video',
    s => s.replace("    var need = want || '/storage/v1/object/public/';", "    var need = want || '';")],
  ['offline-service-harness.js', 'the Phone view installs the worker, racing the desk that owns it',
    s => s.replace("    if (window.__SBM_PREVIEW) return Promise.resolve(null);\r\n    if (!('serviceWorker' in navigator))", "    if (!('serviceWorker' in navigator))")],
  ['offline-service-harness.js', 'the download builds its own REST url instead of replaying the app\'s read',
    s => s.replace("    return SBQ.loadOrder(orderId).then(function (res) {", "    return Promise.resolve({ order: {}, items: [] }).then(function (res) {")],
  ['offline-service-harness.js', 'the marks query is shaped differently, so the cached answer is never read',
    s => s.replace("        jobs.push(sup.from('song_marks').select('*').eq('song_id', sid)", "        jobs.push(sup.from('song_marks').select('id,anchor').eq('song_id', sid)")],
  ['offline-service-harness.js', 'the song id is looked for where it is not, so no song is downloaded at all',
    s => s.replace("        var sid = it.sourceId || it.songId || String(it.id || '').split('--')[0];",
                   "        var sid = it.songId || (it.content && it.content.songId);")],
  ['offline-service-harness.js', 'a liturgy id is queried as though it were a song',
    s => s.replace("        if (it.itemType !== 'song') return;\r\n", '')],
  // The banner that never showed (2026-11-13), and the warm that keeps the
  // next service on the device.
  ['offline-service-harness.js', 'any resolved answer counts as reaching the database, so a 401 reads as online',
    s => s.replace("      return p.then(function (res) { judge(res); return res; },",
                   "      return p.then(function (res) { mark(true); return res; },")],
  ['offline-service-harness.js', 'a cache-served read counts as reaching the database, so the banner never shows',
    s => s.replace("      if (cached) { mark(false); return; }   // the worker had to cover for us\r\n", '')],
  ['offline-service-harness.js', 'a cached Storage picture is taken for proof the database is up',
    s => s.replace("                  String(url).indexOf('/rest/v1/') !== -1;", "                  true;")],
  ['offline-service-harness.js', 'a 5xx is taken for a healthy database',
    s => s.replace("      if (res.status >= 500 || res.status === 0) mark(false);\r\n", '')],
  ['offline-service-harness.js', 'the warm nags the operator it was never asked to serve',
    s => s.replace("      console.warn('[LHC] could not keep the next service offline:', e && e.message);",
                   "      showToast('Could not keep the next service offline', 'error');")],
  // A switch that is ON and doing nothing is worse than one that is off.
  ['offline-service-harness.js', 'the sheet stops saying why this device will not download it by itself',
    s => s.replace("          ((autoOn() && _connRefuses())", "          ((false && _connRefuses())")],
  ['offline-service-harness.js', 'the sheet invents its own wording instead of the reason the warm gives',
    s => s.replace("_esc(_connRefuses()) +", "'Automatic download is off' +")],
  ['offline-service-harness.js', 'the sheet stops pointing at the button that does work',
    s => s.replace("'Use <b>Download now</b> when you are on Wi-Fi.' +", "'' +")],
  ['offline-service-harness.js', 'the notice stays up beside a switch that has been turned off',
    s => s.replace("setAuto(au.checked); _draw(orderId, title, busyNote); };", "setAuto(au.checked); };")],
  ['offline-service-harness.js', 'the warm and the sheet become two decisions that only agree today',
    s => s.replace("    var conn = _connRefuses();\r\n    if (conn) return conn;\r\n", '')],
  ['offline-service-harness.js', 'the warm spends a phone\'s data allowance on Data Saver',
    s => s.replace("      if (c && c.saveData) return 'Data Saver is on';\r\n", '')],
  ['offline-service-harness.js', 'the warm re-downloads the service on every visit',
    s => s.replace("    if (rec && rec.at && (Date.now() - rec.at) < WARM_EVERY) return 'already downloaded today';\r\n", '')],
  ['offline-service-harness.js', 'the warm cuts across a download the operator started',
    s => s.replace("    if (_busy)      return 'a download is already running';\r\n", '')],
  ['offline-service-harness.js', 'it keeps the most recently EDITED order, not this Sunday\'s service',
    s => s.replace("        if (when < bestWhen) { bestWhen = when; next = o; }", "        if (!next) { bestWhen = when; next = o; }")],
  ['offline-service-harness.js', 'a songbook pseudo-order is downloaded as though it were a service',
    s => s.replace("          if (!o || !o.id || String(o.id).indexOf('standalone_') === 0) return;", "          if (!o || !o.id) return;")],
  ['offline-service-harness.js', 'the warm fires during boot, competing with the app painting',
    s => s.replace("      }, tries ? 15000 : 20000);", "      }, 0);")],
  ['offline-service-harness.js', 'a first-ever visit gives up while the worker is still installing',
    s => s.replace("        if (!LHC_Offline.ready() && ++tries < 5) { go(); return; }\r\n", '')],
  // The bar that could not be shut, and the refresh that would have thrown
  // the outage's work away (2026-11-13).
  ['offline-service-harness.js', 'the offline bar cannot be shut and sits over the header all service',
    s => s.replace('class="lhc-off-x" aria-label="Close"', 'class="lhc-off-x" hidden aria-label="Close"')],
  ['offline-service-harness.js', 'closing it hides every future outage too',
    s => s.replace('      if (!mode || _offSeenAt === _offSince()) { offDiv.classList.remove(\'show\'); return; }',
                   '      if (!mode || _offSeenAt !== -1) { offDiv.classList.remove(\'show\'); return; }')],
  ['offline-service-harness.js', 'it announces "back online" to somebody who was never offline',
    s => s.replace("      var mode = off ? 'off' : (_offWasOff ? 'back' : null);", "      var mode = off ? 'off' : 'back';")],
  ['offline-service-harness.js', 'the refresh goes ahead first and throws away what the outage held',
    s => s.replace('      if (!unsaved()) { go(false); return; }\r\n', '      go(false); return;\r\n')],
  // The Songbook's Refresh keeps the choir's takes (2026-11-19, gotcha 108).
  ['songbook-refresh-takes-harness.js', 'a read of the takes empties the store before it lands again',
    s => s.replace('    if (!R._takes[songId]) R._takes[songId] = {};', '    R._takes[songId] = {};')],
  ['songbook-refresh-takes-harness.js', 'a take deleted while the read was out comes back',
    s => s.replace('        Object.keys(had).forEach(function(id) { if (!now[id]) gone[id] = true; });', '')],
  ['songbook-refresh-takes-harness.js', 'Refresh reads the lines again and keeps the takes under their old ids',
    s => s.replace('_sbmTakesStale(b); delete _sbmMarksAt[b];', 'delete _sbmRecsAt[b]; delete _sbmMarksAt[b];')],
  ['songbook-refresh-takes-harness.js', 'a read of the takes that failed is never tried again',
    s => s.replace('      else if (base && window.lhcVoiceRec && !window.lhcVoiceRec.loaded(base)', '      else if (false && base && window.lhcVoiceRec && !window.lhcVoiceRec.loaded(base)')],
  ['songbook-refresh-takes-harness.js', 'another device\'s takes are announced as this device\'s own',
    s => s.replace('if (!quiet && window.lhcVoiceRec._changed)', 'if (window.lhcVoiceRec._changed)')],
  ['songbook-refresh-takes-harness.js', 'a score drawn while the takes are read shows nought again',
    s => s.replace('      window.lhcVoiceRec.paintAll(page);\r\n', '')],
  // Refresh keeps the place (2026-11-19, gotcha 107).
  ['refresh-keeps-place-harness.js', 'a reload from the order landing opens the retired Song Order list again',
    s => s.replace("    if (landing && landing.style.display !== 'none' && landing.getClientRects().length) return null;", "    if (document.body.classList.contains('wo-mode-song')) return 'song';")],
  ['refresh-keeps-place-harness.js', 'back online, LCD Projection reloads the order instead of syncing in place',
    s => s.replace("    if (where === 'service') {" + '\r\n' + "      // A change is acted on once it is seen on two readings", "    if (false) {" + '\r\n' + "      // A change is acted on once it is seen on two readings")],
  ['refresh-keeps-place-harness.js', 'Refresh the rest reloads an order whose changes have not saved',
    s => s.replace('WO.refreshHere({ keepOrder: !!opts.keepOrder })', 'WO.refreshHere({})')],
  ['refresh-keeps-place-harness.js', 'the roster is read over edits nobody has saved',
    s => s.replace('      if (STATE.rosterHasUnsaved && STATE.rosterEdits.size) return Promise.resolve(false);\r\n', '')],
  ['refresh-keeps-place-harness.js', 'the offline bar reloads the page again, and the app starts on Home',
    s => s.replace('window.lhcRefreshHere({ keepOrder: keepOrder })', '(location.reload(), Promise.resolve({}))')],
  ['offline-service-harness.js', '...or reloads anyway when the save will not land',
    s => s.replace('        if (++tries > 25) {           // five seconds', '        if (false) {')],
  ['offline-service-harness.js', 'a save still waiting on its debounce does not count as unsaved',
    s => s.replace("    _soUnsaved = (state === 'pending' || state === 'failed');", "    _soUnsaved = (state === 'failed');")],
  ['offline-service-harness.js', 'the internet coming back no longer saves what the outage held',
    s => s.replace('    console.info(\'[LHC] back online — saving what the outage held\');\r\n    saveImmediately();',
                   '    console.info(\'[LHC] back online\');')],
  ['offline-service-harness.js', 'the retry fires on every read that comes back, not once per reconnect',
    s => s.replace('    if (Date.now() - _soRetryAt < 15000) return;\r\n', '')],
  ['offline-service-harness.js', 'a failed save claims the network is down again, and the two make a loop',
    s => s.replace("    _soSetSaveStatus('failed');\r\n        /* It does NOT tell LHC_Net",
                   "    _soSetSaveStatus('failed');\r\n        if (window.LHC_Net) LHC_Net.mark(false);\r\n        /* It does NOT tell LHC_Net")],
  ['offline-service-harness.js', 'a write is queued to be replayed later, which is how slides get deleted',
    s => s.replace("  var STORE = 'lhc_offline_ready';", "  var STORE = 'lhc_offline_ready', QUEUE = 'lhc_offline_queue';")],
  // The year of a yearless order's service (2026-11-14): from the day it was
  // made, never the roster's or today's year, which turned every 2026
  // "Service - Nov 8" into an upcoming 2027 service on New Year's Day.
  ['order-year-harness.js', 'the year forgets when the order was made and asks the roster again',
    s => s.replace('    var made = _woYearMade(order);\r\n    if (made) return made;\r\n', '')],
  ['order-year-harness.js', '"Jan 3" made in December stays in the year it was made',
    s => s.replace('.getTime() < made - 60 * 86400000) year++;', '.getTime() < made - 60 * 86400000) year += 0;')],
  ['order-year-harness.js', 'a year in the title no longer wins',
    s => s.replace(String.raw`    var m = String((order && order.title) || '').match(/\b(20\d{2})\b/) ||`, '    var m = null ||')],
  ['order-year-harness.js', 'the year is made from the day the order was last edited',
    s => s.replace("    var made = Date.parse((order && (order.createdDate || order.created_date)) || '');",
                   "    var made = Date.parse((order && order.lastEdited) || '');")],
  // The song list folds into a rail on a desk or a tablet; the column takes
  // the width; the controls card is navy (the operator, 2026-11-15).
  ['songbook-side-fold-harness.js', 'folding forgets to fold the layout',
    s => s.replace("    wrap.classList.toggle('is-side-closed', shut);\r\n", '')],
  ['songbook-side-fold-harness.js', 'the column changes width and the chords are not fitted again',
    s => s.replace("    if (next) { try { next.focus({ preventScroll: true }); } catch (e) {} }\r\n    _sbmMarksQueue();\r\n  }\r\n", "    if (next) { try { next.focus({ preventScroll: true }); } catch (e) {} }\r\n  }\r\n")],
  ['songbook-side-fold-harness.js', 'a song whose id has an apostrophe cannot be opened from the rail',
    s => s.replace(String.raw`onclick="WO.sbmSelectSong(\'' + escapeJsArg(String(x.id)) + '\')"`, String.raw`onclick="WO.sbmSelectSong(\'' + escapeHtml(String(x.id)) + '\')"`)],
  ['songbook-side-fold-harness.js', 'folded, the column is only re-centred, never wider',
    s => s.replace('.sbm-wide.is-side-closed .sbm-main { max-width: 1306px; }\r\n', '')],
  ['songbook-side-fold-harness.js', 'the desk\'s controls card goes back to navy',
    s => s.replace("/* The controls card was navy on the wide layout (2026-11-15); the redesign\r\n", ".sbm--wide .sbm-card--controls { background: linear-gradient(135deg, var(--sbm-navy-ink), var(--sbm-navy-2)); }\r\n/* The controls card was navy on the wide layout (2026-11-15); the redesign\r\n")],
  ['item-removal-persists-harness.js', 'the deck is removed and comes straight back on the next load',
    s => s.replace("    if (data) {\r\n      delete currentSermonSlides[sectionId];\r\n      _woNoteRemoved('slides');\r\n    }\r\n", "    delete currentSermonSlides[sectionId];\r\n")],
  ['item-removal-persists-harness.js', 'a kind missing from the payload is pruned with nobody asking',
    s => s.replace("    return !!(mayClear && mayClear[itemType]);", "    return true;")],
  ['item-removal-persists-harness.js', 'an order deliberately emptied trips the guard for every kind at once',
    s => s.replace("    if (clearAll) return true;\r\n", "")],
  ['item-removal-persists-harness.js', 'the rule throws on a save that passes no kind map',
    s => s.replace("    if (kindsInPayload && kindsInPayload[itemType]) return true;", "    if (kindsInPayload[itemType]) return true;")],
  ['item-removal-persists-harness.js', 'the prune goes back to its own inline test',
    s => s.replace("              if (!SBQ._mayClearKind(x.item_type, _kindsInPayload, _mayClear, _clearAll)) {", "              if (!_clearAll && !_kindsInPayload[x.item_type]) {")],
  ['item-removal-persists-harness.js', 'a path that removed nothing still authorises clearing a kind',
    s => s.replace("    if (itemType) _woUserClearedTypes[itemType] = true;", "    _woUserClearedTypes[itemType] = true;")],
  ['item-removal-persists-harness.js', 'the last slide of a reading is noted as a song',
    s => s.replace("source === 'scripture' ? 'scripture' : (isLiturgy ? 'liturgy' : 'song')", "isLiturgy ? 'liturgy' : 'song'")],
  ['item-removal-persists-harness.js', 'a content box comes back after the last one is deleted',
    s => s.replace("    if (box) { box.remove(); _woNoteRemoved('content'); }", "    if (box) box.remove();")],
  ['item-removal-persists-harness.js', 'a removed video is never written at all',
    s => s.replace("    if (typeof autoSaveOrder === 'function') autoSaveOrder();\r\n    showToast('Video removed', 'success');", "    showToast('Video removed', 'success');")],
  ['item-removal-persists-harness.js', 'a reading removed from its banner is not saved',
    s => s.replace("    _woNoteRemoved('scripture');\r\n    if (typeof autoSaveOrder === 'function') autoSaveOrder();\r\n  }\r\n", "  }\r\n")],
  ['item-removal-persists-harness.js', 'an iframe presentation removed by its own button is not saved',
    s => s.replace("    _woNoteRemoved('slides');\r\n    if (typeof autoSaveOrder === 'function') autoSaveOrder();\r\n  }\r\n", "  }\r\n")],
  ['item-removal-persists-harness.js', 'the projected words go back to centred',
    s => s.replace("  var _currentSlideAlign = 'left';", "  var _currentSlideAlign = 'center';")],
  ['item-removal-persists-harness.js', 'a text message with no align centres on the operator screen',
    s => s.replace("      contentEl.style.textAlign = data.align || 'left';", "      contentEl.style.textAlign = data.align || 'center';")],
  ['item-removal-persists-harness.js', 'the projector stylesheet centres the words',
    s => s.replace("rgba(0,0,0,0.5); text-align: left; }'", "rgba(0,0,0,0.5); text-align: center; }'")],
  ['item-removal-persists-harness.js', 'the projector falls back to centred before any align arrives',
    s => s.replace('window._projAlign || "left"', 'window._projAlign || "center"')],
  ['item-removal-persists-harness.js', 'the presenter overlay centres while the wall does not',
    s => s.replace("  .wo-fullscreen-content { position: relative; z-index: 1; text-align: left;", "  .wo-fullscreen-content { position: relative; z-index: 1; text-align: center;")],
  ['item-removal-persists-harness.js', 'Align centre is the pressed button again',
    s => s.replace('class="wo-align-btn active" id="woAlignLeft"', 'class="wo-align-btn" id="woAlignLeft"')],
  ['item-removal-persists-harness.js', 'a presentation removed from a section that has none still clears the kind',
    s => s.replace("    if (data) {\r\n      delete currentSermonSlides[sectionId];\r\n      _woNoteRemoved('slides');\r\n    }\r\n", "    delete currentSermonSlides[sectionId];\r\n    _woNoteRemoved('slides');\r\n")],
  ['item-removal-persists-harness.js', 'a delete button outside any content box still clears the kind',
    s => s.replace("    if (box) { box.remove(); _woNoteRemoved('content'); }", "    if (box) box.remove();\r\n    _woNoteRemoved('content');")],
  ['item-removal-persists-harness.js', 'a section with no video still clears the kind',
    s => s.replace("    if (videoContainer) { videoContainer.remove(); _woNoteRemoved('video'); }", "    if (videoContainer) videoContainer.remove();\r\n    _woNoteRemoved('video');")],
  // The roster's team message (roster-team-message-harness). A change is
  // net over the window: who a date had before its FIRST change, not its last.
  ['roster-team-message-harness.js', 'a change twice is read from its last change, not its first',
    s => s.replace("if (!f[c.role_id] || t < f[c.role_id].t) f[c.role_id]", "f[c.role_id]")],
  ['roster-team-message-harness.js', 'a date newly rostered is marked as changed',
    s => s.replace("          if (was.length) {", "          if (true) {")],
  ['roster-team-message-harness.js', 'two slots trading names count as a change',
    s => s.replace("now.forEach(function(p) { inNow[p.key] = true; });", "now.forEach(function(p, i) { if (was[i] && was[i].key === p.key) inNow[p.key] = true; });")],
  ['roster-team-message-harness.js', 'the 13th is written "13rd"',
    s => s.replace("var sfx = (t >= 11 && t <= 13) ? 'th' : ", "var sfx = ")],
  ['roster-team-message-harness.js', 'names awaiting confirmation are not counted',
    s => s.replace("if (r.pending_confirmation) e.pending++;", "")],
  ['roster-team-message-harness.js', 'unsaved edits are left out of the message',
    s => s.replace("var ov = self._tmOverlay([].concat.apply([], res[0]), res[1] || [], self._tmLocal(), new Date().toISOString());",
                   "var ov = { rows: [].concat.apply([], res[0]), changes: res[1] || [], edits: 0 };")],
  ['roster-team-message-harness.js', 'the change log is paged with no tie-break, so a page can repeat or drop rows',
    s => s.replace(".order('changed_at', { ascending: true }).order('id', { ascending: true })", ".order('changed_at', { ascending: true })")],
  ['roster-team-message-harness.js', 'the team message goes by wa.me',
    s => s.replace("if (msg.length <= 3500) { window.open(this._enWaUrl('', msg), '_blank', 'noopener'); return; }",
                   "if (msg.length <= 3500) { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener'); return; }")],
  // Features still wired to the retired Apps Script backend (gas-leftovers-harness).
  ['gas-leftovers-harness.js', 'anyone may put a name back from a cell\'s history',
    s => s.replace("if (!STATE.picMode || !td || !val) return;", "if (!td || !val) return;")],
  ['gas-leftovers-harness.js', 'a cell\'s history lists the same date of another year',
    s => s.replace("return !!at && at.y === Number(year);", "return !!at;")],
  ['gas-leftovers-harness.js', 'a Liturgist put back leaves Communion Assistant 1 behind',
    s => s.replace("      self._mirrorLiturgist(key, roleId, oldVal, val, timestamp);", "")],
  ['gas-leftovers-harness.js', 'every old name the cell held again says "now"',
    s => s.replace("var now = !nowShown && e.value === cur", "var now = e.value === cur")],
  ['gas-leftovers-harness.js', 'a link that is not a Google Doc is sent to the route anyway',
    s => s.replace("if (!m) return { success: false, error: 'That is not a Google Doc.' };", "if (!m) m = [0, ''];")],
  ['gas-leftovers-harness.js', 'a .txt upload is taken for a video again',
    s => s.replace("mimeType.startsWith('text/') ||", "false ||")],
  ['roster-team-message-harness.js', 'a duty chosen in the picker opens the preview on the last duty instead',
    s => s.replace("        self.openTeamMessage(key);", "        self.openTeamMessage();")],
  // The bridge answering every name asked, and the song form's Upload File (gas-leftovers-harness).
  ['gas-leftovers-harness.js', 'the bridge has no getWebPageText, so the Parse box sticks on "Fetching"',
    s => s.replace("      getWebPageText:        async function() { return { error: 'NO_FETCH' }; },", "")],
  ['gas-leftovers-harness.js', 'Parse trims a chord sheet\'s rows again',
    s => s.replace("return fit.ok ? window.lhcSheetTidy(ls, meta || {}) : _formatLyricsForSlides(ls.join('\\n'));", "return _formatLyricsForSlides(ls.join('\\n'));")],
  ['gas-leftovers-harness.js', 'OCR leaves its uploaded picture behind',
    s => s.replace("    if (path) { try { deleteFromSupabase(path); } catch (e) {} }", "")],
  ['gas-leftovers-harness.js', 'OCR asks the reader to file the page, not read its chords',
    s => s.replace("body: JSON.stringify({ mode: 'chords', urls: [up.url], vocab: {", "body: JSON.stringify({ mode: 'document', urls: [up.url], vocab: {")],
  ['liturgy-song-words-harness.js', 'the lent editor never hands its words back',
    s => s.replace('    if (lent && typeof lent.save === \'function\' && lent.save(lyrics) === false) return;', '')],
  ['liturgy-song-words-harness.js', 'Cancel never tells the window it closed',
    s => s.replace('    if (lent && typeof lent.closed === \'function\') { try { lent.closed(); } catch (e) {} }', '')],
  ['liturgy-song-words-harness.js', 'the lent editor opens with the slide preview (not the Songbook\'s dress)',
    s => s.replace('  modal.classList.add(\'lyrics-editor-modal--sb\');\r\n  modal.classList.add(\'lyrics-editor-modal--sheet\');', '')],
  ['liturgy-song-words-harness.js', 'the review keeps the library\'s whole song as words of its own',
    s => s.replace('    p.lyrics = w && w === lib ? \'\' : w;', '    p.lyrics = w;')],
  ['liturgy-song-words-harness.js', 'the review marks a song edited back to its printed words as changed',
    s => s.replace('    if (!p.edited) { p.lyrics = p.printed.lyrics;', '    if (false) { p.lyrics = p.printed.lyrics;')],
  ['liturgy-song-words-harness.js', 'words saved for a review closed meanwhile change it anyway',
    s => s.replace('        if (_cv !== cv) return true;', '')],
  ['liturgy-song-words-harness.js', 'Put back as printed does nothing',
    s => s.replace('    if (!p || !p.printed) return;', '    return;')],
  ['liturgy-song-words-harness.js', 'a copy\'s words are shown in its own key, not the key sung',
    s => s.replace('shown: steps ? _sbLyrShown(lines, steps).join(\'\\n\') : stored,', 'shown: stored,')],
  ['liturgy-song-words-harness.js', 'words typed in the key sung are saved in that key',
    s => s.replace('    if (!x || !x.steps) return typed;', '    return typed;')],
  ['liturgy-song-words-harness.js', 'the window saves over words changed somewhere else since it opened',
    s => s.replace('      if (_sbNormWords(_woLibSongWords(sg0).stored) !== _sbNormWords(sx.stored)) {', '      if (false) {')],
  ['liturgy-song-words-harness.js', 'the window saves over a song someone is editing in a Songbook',
    s => s.replace('      if (base0 && edIsLockedByOther(_sbEditKey(base0))) {', '      if (false) {')],
  ['liturgy-song-words-harness.js', 'the window\'s song words are never written',
    s => s.replace('        _sbSetCopyWords(g.sg, g.words);', '')],
  ['liturgy-song-words-harness.js', 'the window\'s draft carries no words for a song',
    s => s.replace('      if (sw) { p.words = sw.shown;', '      if (false) { p.words = sw.shown;')],
  ['liturgy-song-words-harness.js', 'the window\'s Save leaves the songs out',
    s => s.replace('      plan.songs.push({ id: p.id, words: p.words, shown: p.was, stored: p.stored, steps: p.steps || 0 });', '')],
  ['liturgy-song-words-harness.js', 'a song\'s words alone leave nothing to save',
    s => s.replace('|| plan.order || plan.songs.length);', '|| plan.order);')],
  ['liturgy-song-words-harness.js', 'a song in two sections is sent twice',
    s => s.replace('      songSeen[p.id] = true;', '')],
  ['liturgy-song-words-harness.js', 'the same words again make another Undo step',
    s => s.replace('          if (!qs.length || qs[0].words === t) return null;', '          if (!qs.length) return null;')],
  ['liturgy-song-words-harness.js', 'trailing spaces count as a change to a song\'s words',
    s => s.replace('    var t = function(x) { return String(x == null ? \'\' : x).replace(/\\r/g, \'\').replace(/[ \\t]+$/gm, \'\').replace(/\\s+$/, \'\'); };', '    var t = function(x) { return String(x == null ? \'\' : x); };')],
  ['liturgy-song-words-harness.js', 'the window draws a song as a locked row again',
    s => s.replace('    var e = cmp ? cmp.byItem[_spPadPid(p)] : null;\r\n    if (p.kind === \'song\') return _spPadSongHtml(p);', '    var e = cmp ? cmp.byItem[_spPadPid(p)] : null;')],
  ['liturgy-song-words-harness.js', 'the review never shows a song\'s words or its button',
    s => s.replace('                (p.kind === \'song\' && p.songId ? _cvSongWordsHtml(p, i, j) : \'\') +', '                \'\' +')],
  ['review-after-565-harness.js', 'Undo forgets which words a step changed',
    s => s.replace('    before.wd = _lbdWordsDelta(before);\r\n', '')],
  ['review-after-565-harness.js', 'Undo puts back words changed since the step',
    s => s.replace('      if (!d || !d.s || _lbdWordsKey(_lbdWordsOf(d.s)) !== _lbdWordsKey(d.from)) return;', '      if (!d || !d.s) return;')],
  ['review-after-565-harness.js', 'Redo has nothing to put back',
    s => s.replace('    cur.wd = _lbdRestore(_lbdUndoStack.pop());', '    _lbdRestore(_lbdUndoStack.pop()); cur.wd = [];')],
  ['review-after-565-harness.js', 'words put back leave a field the song never had, empty',
    s => s.replace('      if (w[k] === undefined) delete s[k]; else s[k] = w[k];', '      s[k] = w[k];')],
  ['review-after-565-harness.js', 'the LCD slides do not follow words put back',
    s => s.replace('    _sbCanonicalText[s.id] = s.lyrics || \'\';\r\n    _sbSlidesFollow(s, before);', '    _sbCanonicalText[s.id] = s.lyrics || \'\';')],
  ['review-after-565-harness.js', 'the Songbook is not told of words Undo put back',
    s => s.replace('    _lbdRedoStack.push(cur);\r\n    _lbdCommit();\r\n    if (cur.wd.length) _lbdWordsSaved();', '    _lbdRedoStack.push(cur);\r\n    _lbdCommit();')],
  ['review-after-565-harness.js', 'Remove keeps the verses the liturgy gave',
    s => s.replace('      if (w.words && w.given != null && norm(sg.customLyrics || sg.lyrics) === norm(w.given)) {', '      if (false) {')],
  ['review-after-565-harness.js', 'Remove puts back words changed since',
    s => s.replace('      if (w.words && w.given != null && norm(sg.customLyrics || sg.lyrics) === norm(w.given)) {', '      if (w.words && w.given != null) {')],
  ['review-after-565-harness.js', 'Use never notes what the copy had',
    s => s.replace('        if (rec) { rec.words = wasW; rec.given = e.lyrics; }', '')],
  ['review-after-565-harness.js', 'Remove in the Builder leaves the slides as they were',
    s => s.replace('      songOrderSections.forEach(function(sg) { if (sg && sg.id in lyr && sg.lyrics !== lyr[sg.id]) _woWordsFollow(sg, lyr[sg.id]); });', '')],
  ['review-after-565-harness.js', 'a document section the order no longer has is still "the same"',
    s => s.replace('    if (!oldSec) return false;', '    if (!oldSec) return true;')],
  ['review-after-565-harness.js', 'a waiting medley is placed one song at a time',
    s => s.replace('        var md = typeof _woMedleyOf === \'function\' ? _woMedleyOf(e.id) : null;', '        var md = null;')],
  ['liturgy-pdf-convert-harness.js', 'an unmarked library hymn is the whole song again',
    s => s.replace('    if (sung.length < 2) {\r\n      blocks = []; cur = null;', '    if (false) {\r\n      blocks = []; cur = null;')],
  ['liturgy-pdf-convert-harness.js', 'an instruction between a hymn\'s verses is a lyric again',
    s => s.replace('(!aiOmit[k] && k === from)', '!aiOmit[k]')],
  ['liturgy-pdf-convert-harness.js', 'a PDF that will not read has no way to the AI',
    s => s.replace('((cv.how === \'word\' && !cv.gdoc) || cv.how === \'pdf\' ? ', '(cv.how === \'word\' && !cv.gdoc ? ')],
  ['liturgy-library-sundays-harness.js', 'choosing a date keeps the last date\'s order on the card',
    s => s.replace('    _spSelect(d, t, _mvTodayIso());\r\n    renderService();\r\n    _spLoadDate(d, ++_spTok);', '    d.next = t;\r\n    renderService();\r\n    _spLoadDate(d, ++_spTok);')],
  ['liturgy-library-sundays-harness.js', 'the page forgets the date chosen when it reads again',
    s => s.replace('      var next = (_sp.at && dates.filter(function(x) { return x.key === _sp.at; })[0]) || coming;', '      var next = coming;')],
  ['liturgy-library-sundays-harness.js', 'the row shows every year\'s Sundays at once',
    s => s.replace('    var run = list.filter(function(x) { return _llChurchYear(x.key) === cy; });', '    var run = list.slice();')],
  ['liturgy-library-sundays-harness.js', 'the coming Sunday is not marked Next',
    s => s.replace('(nx ? \'<em>Next</em>\' : \'\')', '\'\'')],
  ['liturgy-library-sundays-harness.js', 'a date gone by still offers Use',
    s => s.replace('        (past ? \'<p class="sp-make__none">No order was made for this service.</p>\' : list +', '        (false ? \'\' : list +')],
  ['liturgy-library-sundays-harness.js', 'Advent\'s tile asks which service, or opens readings',
    s => s.replace('    if (ids.length === 1) { openService(ids[0], \'hub\', \'order\', \'\'); return; }\r\n', '')],
  ['liturgy-library-sundays-harness.js', 'the season\'s services are listed in their own order, not by date',
    s => s.replace('      if (!!a.next !== !!b.next) return a.next ? -1 : 1;', '      return a.i - b.i;')],
  ['liturgy-library-sundays-harness.js', 'the files are one list again, no edge of their own',
    s => s.replace('#liturgyServicePanel .svp-rows .sp-doc.sp-doc2, #liturgyServicePanel .svp-rows .sp-doc.sp-doc2:first-child { border: 2px solid #2b2419; border-radius: 12px; }', '')],
  ['liturgy-library-sundays-harness.js', 'a use on another date of this service opens the Builder',
    s => s.replace('    if (at) {\r\n      _sp.tab = \'order\'; _sp.res = \'liturgy\';\r\n      spAt(at.key);', '    if (false) {\r\n      _sp.tab = \'order\'; _sp.res = \'liturgy\';\r\n      spAt(at.key);')],
  ['liturgy-library-sundays-harness.js', '"This Year" follows the date chosen',
    s => s.replace('    var n = d && (d.coming || d.next), k = n ? String(n.key || \'\') : \'\';', '    var n = d && d.next, k = n ? String(n.key || \'\') : \'\';')],
  ['liturgy-library-sundays-harness.js', 'the Baptism of Our Lord is called "1st"',
    s => s.replace('/ \\d+$/.test(s.short || \'\')', 'true')],
  ['liturgy-library-sundays-harness.js', 'a service the library does not have is offered',
    s => s.replace('    return (LL_SEASON_OCCS[key] || []).filter(function(id) { return !!getOccasionById(id); });', '    return (LL_SEASON_OCCS[key] || []).slice();')],
  ['liturgy-library-sundays-harness.js', 'the window leaves its Escape key behind',
    s => s.replace('    if (_llSpKey) { document.removeEventListener(\'keydown\', _llSpKey); _llSpKey = null; }', '')],
  ['liturgy-library-sundays-harness.js', 'a date\'s order and liturgy are not shown',
    s => s.replace('(st ? \'<i class="svp-sun__dot is-\' + st + \'" aria-hidden="true"></i>\' : \'\')', '\'\'')],
  ['liturgy-library-sundays-harness.js', 'the planning tabs stay on the date they had',
    s => s.replace('    if (_pl.occ === _sp.occ) _pl.key = \'\';', '')],
  ['roster-day-by-date-harness.js', 'a date with no day typed is still no service',
    s => s.replace('          var named = SBQ_READINGS.rosterDayName(iso);', '          var named = null;')],
  ['roster-day-by-date-harness.js', 'the date\'s name is written over a day typed',
    s => s.replace('          if (out[iso].day) return;\r\n          var named', '          var named')],
  ['roster-day-by-date-harness.js', 'the Watchnight\'s name lands on the morning of 31 Dec',
    s => s.replace('        if (/\\bpm\\b/i.test(sp.dateStr || \'\') !== pm) continue;\r\n', '')],
  ['roster-day-by-date-harness.js', 'the date\'s colour is not taken',
    s => s.replace('          if (!out[iso].color && named.color) out[iso].color = named.color;', '')],
  ['roster-day-by-date-harness.js', 'the date\'s colour is written over a colour typed',
    s => s.replace('if (!out[iso].color && named.color) out[iso].color', 'if (named.color) out[iso].color')],
  ['roster-day-by-date-harness.js', 'a Roster that throws takes the read down',
    s => s.replace('      try { list = RE.getSpecialDays(k.year, k.month) || []; } catch (e) { return null; }', '      list = RE.getSpecialDays(k.year, k.month) || [];')],
  ['roster-day-by-date-harness.js', 'the walk through starts over the Use window',
    s => s.replace("!document.querySelector('.sp-usewin, #cvModal, #spCmp') && ", '')],
  ['roster-day-by-date-harness.js', 'every service is called a Sunday',
    s => s.replace(".getDay() === 0 ? 'Sunday' : 'service';", ".getDay() === 0 ? 'Sunday' : 'Sunday';")],
  ['watchnight-service-harness.js', 'Auto-Suggest overwrites a Special service',
    s => s.replace("      return v === 'Traditional' || v === 'Contemporary' || v === 'Special';", "      return v === 'Traditional' || v === 'Contemporary';")],
  ['watchnight-service-harness.js', 'Auto-Suggest fills a type without asking the rule',
    s => s.replace('        var hasType = self.hasServiceType(existingVal);', "        var hasType = existingVal === 'Traditional' || existingVal === 'Contemporary';")],
  ['watchnight-service-harness.js', 'Auto-Suggest\'s list calls a Special date unset',
    s => s.replace('        var hasType = self.hasServiceType(val);', "        var hasType = val === 'Traditional' || val === 'Contemporary';")],
  // The Builder's Export (2026-12-09): "Pastor:" and "Congregation:" were
  // printed over their words, the speakers' column a fixed 30pt. Each case
  // puts one fixed offset or one old size back.
  //
  // The column fixed again, whatever the part's names.
  ['liturgy-builder-harness.js', 'the PDF\'s speakers\' column is a fixed width again',
    s => s.replace('var partCol = _lbdExportCol(p), col = colFor(p, fs);', 'var partCol = _lbdExportCol(p), col = COL;')],
  ['liturgy-builder-harness.js', 'the speakers\' column ignores the names it is given',
    s => s.replace('if (w + gap <= max && w + gap > col) col = w + gap;', 'if (false) col = w + gap;')],
  ['liturgy-builder-harness.js', 'a name too wide for any column is printed beside its words anyway',
    s => s.replace('if (who && (!hasCol || doc.getTextWidth(who) + GAP > col)) {', 'if (false) {')],
  ['liturgy-builder-harness.js', 'the footer\'s service name runs into the page number',
    s => s.replace('      if (doc.getTextWidth(s) <= width) return s;\r\n', '      return s;\r\n')],
  ['liturgy-builder-harness.js', 'a word wider than the line runs past the margin',
    s => s.replace('while (!sp && tw > width - w && tok.length > 1) {', 'while (false) {')],
  ['liturgy-builder-harness.js', 'a section\'s name starts at a fixed 24pt, into a three-figure number',
    s => s.replace('var HX = Math.max(26, Math.ceil(numW + GAP));', 'var HX = 24;')],
  ['liturgy-builder-harness.js', 'a part\'s kind runs into its title again, its spaces folded to one',
    s => s.replace("f: 'helvetica', b: true, s: SZ.kind, c: GREY, pre: true }];", "f: 'helvetica', b: true, s: SZ.kind, c: GREY }];")],
  ['liturgy-builder-harness.js', 'the PDF\'s words are back at 11.5pt',
    s => s.replace('var BODY = 13.5, LEAD = 19, GAP = 8,', 'var BODY = 11.5, LEAD = 16, GAP = 8,')],
  ['liturgy-builder-harness.js', 'the PDF\'s headings, notes and footer are back at their old sizes',
    s => s.replace('var SZ = { kicker: 10.5, title: 26, sub: 14, note: 12.5, head: 17, kind: 9.5, part: 14.5, meta: 12, label: 12, foot: 10.5 };',
                   'var SZ = { kicker: 8.5, title: 24, sub: 12, note: 10.5, head: 15, kind: 7.5, part: 12.5, meta: 10, label: 10, foot: 8.5 };')],
  ['liturgy-builder-harness.js', 'the Word document\'s words are back at 11.5pt',
    s => s.replace('<w:sz w:val="27"/><w:szCs w:val="27"/>', '<w:sz w:val="23"/><w:szCs w:val="23"/>')],
  ['liturgy-builder-harness.js', 'the Word document\'s section headings are back at 15pt',
    s => s.replace('<w:sz w:val="34"/><w:szCs w:val="34"/>', '<w:sz w:val="30"/><w:szCs w:val="30"/>')],
  ['liturgy-builder-harness.js', 'a .docx part with "Congregation:" keeps the style\'s narrow tab',
    s => s.replace("ps.push([hasCol ? 'LbdLine' : 'LbdBody', runs, hasCol ? tabX + sp + indX : sp,", "ps.push([hasCol ? 'LbdLine' : 'LbdBody', runs, sp,")],
  ['liturgy-builder-harness.js', 'a .docx part\'s wide tab leaves the style\'s narrow one in place before it',
    s => s.replace('\'<w:tabs><w:tab w:val="clear" w:pos="680"/><w:tab w:val="left" w:pos="\' + tw', '\'<w:tabs><w:tab w:val="left" w:pos="\' + tw')],
  ['liturgy-builder-harness.js', 'the .docx measures every name as nothing',
    s => s.replace('    return em / 1000 * size;', '    return 0;')],
  ['liturgy-builder-harness.js', 'a .docx name too wide for any column is followed by a tab, not a line break',
    s => s.replace("(own ? '<w:r><w:br/></w:r>' : Rn('', { tab: true }))", "Rn('', { tab: true })")],
  ['liturgy-builder-harness.js', 'the .docx headings keep the old 480 tab, short of "19."',
    s => s.replace("    m.sections.forEach(function(sec) { hTab = Math.max(hTab, Math.ceil((_lbdDocxPt(sec.num + '.', 17) + 8) * 20)); });\r\n", '')],
  // The numbered overview on the first page (2026-12-09).
  ['liturgy-builder-harness.js', 'the overview is never drawn in the PDF',
    s => s.replace('    if (m.overview !== false && m.sections.length) {\r\n      var OVX', '    if (false) {\r\n      var OVX')],
  ['liturgy-builder-harness.js', 'the PDF overview\'s sections go unnumbered',
    s => s.replace('        doc.text(_lbdPdfText(r.num + \'.\'), L, base);\r\n', '')],
  ['liturgy-builder-harness.js', 'the PDF overview keeps only the first line of a long name',
    s => s.replace('var name = wrap([{ t: sec.title, b: true, s: s }], OVX - 12 - nx)', 'var name = wrap([{ t: sec.title, b: true, s: s }], OVX - 12 - nx).slice(0, 1)')],
  ['liturgy-builder-harness.js', 'the PDF overview never comes down in size to stay in two pages',
    s => s.replace('      while (ovPages(ov) > 2 && ovSc > 0.7 + 1e-9) { ovSc = Math.round((ovSc - 0.05) * 100) / 100; ov = ovLay(ovSc); }\r\n', '')],
  ['liturgy-builder-harness.js', 'the PDF overview has no floor to its size',
    s => s.replace('while (ovPages(ov) > 2 && ovSc > 0.7 + 1e-9)', 'while (ovPages(ov) > 2 && ovSc > 0.3 + 1e-9)')],
  ['liturgy-builder-harness.js', 'the PDF overview never comes down a little to stay on the first page',
    s => s.replace('      if (ovPages(ov) > 1) {\r\n        for (var s1 = 0.95;', '      if (false) {\r\n        for (var s1 = 0.95;')],
  ['liturgy-builder-harness.js', 'the PDF overview runs past the foot of a page',
    s => s.replace('        room(r.h + OVGAP);\r\n        var base = y + ov.lead * 0.74;', '        var base = y + ov.lead * 0.74;')],
  ['liturgy-builder-harness.js', 'the liturgy starts on the overview\'s page',
    s => s.replace('      doc.addPage(); y = TOP;\r\n    }\r\n    if (m.notes) note(m.notes, \'Service notes:\');', '    }\r\n    if (m.notes) note(m.notes, \'Service notes:\');')],
  ['liturgy-builder-harness.js', 'the Readings page\'s export gets an overview',
    s => s.replace('occasion: m.occasion || \'\', notes: \'\', overview: false,', 'occasion: m.occasion || \'\', notes: \'\',')],
  ['liturgy-builder-harness.js', 'a reading in the overview loses what it is ("Gospel:")',
    s => s.replace('return k + \': \' + t;\r\n    return t || k;', 'return t;\r\n    return t || k;')],
  ['liturgy-builder-harness.js', 'the Word document has no overview',
    s => s.replace('    body += m.overview !== false && m.sections.length ? _lbdDocxOv(m, X) : \'\';\r\n', '')],
  ['liturgy-builder-harness.js', 'the Word overview runs straight into the liturgy, no page break',
    s => s.replace('      \'<w:p><w:r><w:br w:type="page"/></w:r></w:p>\';\r\n  }', '      \'\';\r\n  }')],
  ['liturgy-builder-harness.js', 'the Word overview never comes down in size',
    s => s.replace('sc = _lbdDocxOvScale(m), sz = Math.round(27 * sc)', 'sc = 1, sz = Math.round(27 * sc)')],
  ['liturgy-builder-harness.js', 'the Word overview never comes down a little to stay on the first page',
    s => s.replace('    for (var s1 = 0.95; s1 > 0.8 - 1e-9; s1 = Math.round((s1 - 0.05) * 100) / 100) if (est(s1) <= one * 0.9) return s1;\r\n', '')],
  ['liturgy-builder-harness.js', 'the Word overview\'s table settings are out of the schema\'s order',
    s => s.replace('\'<w:tbl><w:tblPr><w:tblW w:w="9412" w:type="dxa"/><w:tblLayout w:type="fixed"/>\'', '\'<w:tbl><w:tblPr><w:tblLayout w:type="fixed"/><w:tblW w:w="9412" w:type="dxa"/>\'')],
  ['liturgy-builder-harness.js', 'an empty section\'s cell in the Word overview holds no paragraph',
    s => s.replace('.join(\'\') : P(\'LbdOv\', \'\')) +', '.join(\'\') : \'\') +')],
  // Where a part breaks across pages, the overview's lines, a rename (2026-12-09).
  ['liturgy-builder-harness.js', 'a part that would fit a little smaller is never drawn smaller',
    s => s.replace('for (var s2 = 0.95; s2 > 0.85 - 1e-9;', 'for (var s2 = 0.95; s2 > 2;')],
  ['liturgy-builder-harness.js', 'a part is drawn as small as it takes to stay whole',
    s => s.replace('for (var s2 = 0.95; s2 > 0.85 - 1e-9;', 'for (var s2 = 0.95; s2 > 0.3 - 1e-9;')],
  ['liturgy-builder-harness.js', 'a break may leave one line of a part before it',
    s => s.replace('if (here < (a ? 1 : 3) || left - here < next) continue;', 'if (here < 1 || left - here < next) continue;')],
  ['liturgy-builder-harness.js', 'a break may leave one line of a part after it',
    s => s.replace('if (here < (a ? 1 : 3) || left - here < next) continue;', 'if (here < (a ? 1 : 3) || left - here < 1) continue;')],
  ['liturgy-builder-harness.js', 'a break leaves only 2 lines after it, not half the part',
    s => s.replace('next = Math.min(Math.ceil(total / 2), 6), left = linesIn(rs, a, last)', 'next = Math.min(Math.ceil(total / 2), 2), left = linesIn(rs, a, last)')],
  ['liturgy-builder-harness.js', 'a split ignores where a speaker\'s lines end',
    s => s.replace('      if (para >= 0 && linesIn(rs, para + 1, best) <= 3) best = para;\r\n', '')],
  ['liturgy-builder-harness.js', 'a section heading stays on the page its first part has left',
    s => s.replace('        if (!ok) { doc.addPage(); y = TOP; } else y += 12;', '        y += 12;')],
  ['liturgy-builder-harness.js', 'Word keeps no paragraph with the next',
    s => s.replace('body += P(x[0], x[1], (keeps[i] ? \'<w:keepNext/>\' : \'\') + x[2]);', 'body += P(x[0], x[1], x[2]);')],
  ['liturgy-builder-harness.js', 'Word keeps only the first 3 lines of a part together',
    s => s.replace('      return i < counts.length - 1 && (head < 3 || tail < next);', '      return i < counts.length - 1 && head < 3;')],
  ['liturgy-builder-harness.js', 'Word counts every paragraph as one line',
    s => s.replace('_lbdDocxLines(ln.text, BODY, 9412 - (hasCol ? Math.max(tw, 680) : 0)) + (own ? 1 : 0)', '1 + (own ? 1 : 0)')],
  ['liturgy-builder-harness.js', 'Word has no widow control',
    s => s.replace('<w:pPr><w:widowControl/><w:spacing w:after="0" w:line="\'', '<w:pPr><w:spacing w:after="0" w:line="\'')],
  ['liturgy-builder-harness.js', 'the overview\'s line after a section is the old faint one',
    s => s.replace('        doc.setDrawColor(150, 140, 118); doc.setLineWidth(0.6); doc.line(L, y, R, y);', '        doc.setDrawColor(229, 225, 214); doc.setLineWidth(0.5); doc.line(L, y, R, y);')],
  ['liturgy-builder-harness.js', 'the Word overview\'s line after a section is the old faint one',
    s => s.replace('w:sz="6" w:space="0" w:color="968C76"', 'w:sz="4" w:space="0" w:color="E5E1D6"')],
  ['liturgy-builder-harness.js', 'a rename leaves the open order with its old name, for its next save to put back',
    s => s.replace('          currentOrderData.title = trimmedTitle;\r\n          currentOrderData.orderName = trimmedTitle;\r\n', '')],
  // ...and a Word document wherever the PDF is (2026-12-09).
  ['liturgy-sundays-harness.js', 'the service page\'s Word export makes a PDF after all',
    s => s.replace("    var word = kind === 'docx', m;\r\n    try { m = _woLibExportModel(", "    var word = false, m;\r\n    try { m = _woLibExportModel(")],
  ['liturgy-sundays-harness.js', 'a Word file refused by the share sheet is lost instead of downloaded',
    s => s.replace("              if (err && err.name === 'NotAllowedError') { _lbdDownload(blob, name); return 'saved'; }\r\n", '')],
  ['liturgy-sundays-harness.js', 'the service page\'s menu offers no Word document',
    s => s.replace(" +\r\n        item('word', 'fa-file-word', 'Download as a Word document') + item('wshare', 'fa-paper-plane', 'Share the Word document')", '')],
  ['liturgy-sundays-harness.js', 'the menu\'s Word entries make a PDF',
    s => s.replace("    else if (act === 'word') spoPdf(false, true); else if (act === 'wshare') spoPdf(true, true);", "    else if (act === 'word') spoPdf(false); else if (act === 'wshare') spoPdf(true);")],
  ['liturgy-book-doc-harness.js', 'the Liturgy Book offers no Word document',
    s => s.replace("      { label: 'Download as a Word document', icon: 'fa-regular fa-file-word', run: function() { lbdExport('docx'); } },\r\n      { label: 'Change log: past versions'", "      { label: 'Change log: past versions'")],
  ['deck-filename-harness.js', 'a tile name is cut without regard for its extension again',
    s => s.replace("      name: _lhcShortName(fileName, 40),", "      name: String(fileName).substring(0, 40),")],
  ['deck-filename-harness.js', 'a deck uploaded straight into the tray loses its extension',
    s => s.replace("                  type: 'document', category: category, name: _lhcShortName(file.name, 40),", "                  type: 'document', category: category, name: file.name.substring(0, 40),")],
  ['deck-filename-harness.js', 'a picture in the tray loses its extension',
    s => s.replace("              type: mediaType, category: category, name: _lhcShortName(file.name, 40),", "              type: mediaType, category: category, name: file.name.substring(0, 40),")],
  ['deck-filename-harness.js', 'the shortener goes back to cutting blind',
    s => s.replace('  if (!m || m[0].length + 2 > cap) return s.slice(0, cap);', '  return s.slice(0, cap);')],
  ['deck-filename-harness.js', 'the extension is kept but the name overruns its cap',
    s => s.replace('  return s.slice(0, cap - m[0].length) + m[0];', '  return s.slice(0, cap) + m[0];')],
  ['deck-filename-harness.js', 'the shortener has no default cap',
    s => s.replace('  var cap = max || 40;', '  var cap = max;')],
  ['deck-filename-harness.js', 'a missing name becomes the word null',
    s => s.replace("  var s = String(name == null ? '' : name);", '  var s = String(name);')],
  ['deck-filename-harness.js', 'the File is named from the tile label again',
    s => s.replace('new File([blob], _lcdDocFileName(bg)', 'new File([blob], bg.name || \"document\"')],
  ['deck-filename-harness.js', 'a name that already has its extension is rewritten from the path',
    s => s.replace("    if (/\\.(pptx?|pdf|docx?|key|odp)$/i.test(name)) return name;\r\n", '')],
  ['deck-filename-harness.js', 'a dotted folder in the path is read as the extension',
    s => s.replace('/\\.([a-z0-9]{1,8})(?:[?#]|$)/i.exec(where.path', '/\\.([a-z0-9]{1,8})/i.exec(where.path')],
  ['deck-filename-harness.js', 'the truncated tail is left on in front of the real extension',
    s => s.replace('      name = name.slice(0, name.length - tail[0].length);', '      name = name;')],
  ['deck-filename-harness.js', 'any tail that looks like an extension is cut off the name',
    s => s.replace("    if (tail && ext.indexOf(tail[1].toLowerCase()) === 0) {", '    if (tail) {')],
  ['deck-filename-harness.js', 'a conversion that returns no presentation id is embedded anyway',
    s => s.replace('      if (!conv || conv.error || !conv.presentationId) {', '      if (!conv || conv.error) {')],
  ['deck-filename-harness.js', 'a converted deck never reaches the viewer at all',
    s => s.replace('      if (!conv || conv.error || !conv.presentationId) {', '      if (true) {')],
  ['deck-filename-harness.js', 'where the file is, asked two different ways again',
    s => s.replace('    var where = _bgShared(bg || {});\r\n    if (!where.url) {', '    if (!bg.url) {')],
  ['deck-filename-harness.js', 'a background in the Media Tray loses its extension',
    s => s.replace('        name: _lhcShortName(file.name, 20),', '        name: file.name.substring(0, 20),')],
  ['deck-filename-harness.js', 'a file that makes no slides goes back to saying nothing',
    s => s.replace("        showToast('\\u201c' + file.name + '\\u201d is not a presentation, a PDF or a picture \\u2014 ' +\r\n                  'there is nothing in it to add as slides', 'warning');\r\n", '')],
  ['lcd-subsection-titles-harness.js', 'the console draws a title without its markers, so a save strips it',
    s => s.replace('<div class="wo-slide-line wo-slide-line--title" title="This line is projected as a title">\' + escapeHtml(clean)', '<div class="wo-slide-line wo-slide-line--title">\' + escapeHtml(_slideTitleOf(clean))')],
  ['lcd-subsection-titles-harness.js', 'a half-marked line counts as a title',
    s => s.replace('/^\\u2261 (.+) \\u2261$/', '/^\\u2261 (.+)/')],
  ['lcd-subsection-titles-harness.js', 'a title line is no longer drawn as one',
    s => s.replace('    if (_slideTitleOf(clean)) {', '    if (false) {')],
  ['lcd-subsection-titles-harness.js', 'the blank line under a title comes back',
    s => s.replace("' \u2261\\n' + text;", "' \u2261\\n\\n' + text;")],
  ['lcd-subsection-titles-harness.js', 'a <br> is put back beside a block, so the title gets its empty line',
    s => s.replace(/    if \(i > 0 && !block && !prevBlock\) out \+= '<br>';/g, "    if (i > 0) out += '<br>';")],
  ['lcd-subsection-titles-harness.js', 'the join stops separating two plain lines at all',
    s => s.replace(/    if \(i > 0 && !block && !prevBlock\) out \+= '<br>';/g, '')],
  ['lcd-subsection-titles-harness.js', 'a subsection heading loses its bin again',
    s => s.replace('      allBtn +\r\n      delBtn +', '      allBtn +')],
  ['lcd-subsection-titles-harness.js', 'a heading with no item id is given a bin that addresses nothing',
    s => s.replace('    var delBtn = (groupId && sectionId)', '    var delBtn = (true)')],
  ['lcd-subsection-titles-harness.js', 'the removal no longer asks first',
    s => s.replace('      if (ok) _lcdDoRemoveItemGroup(kind, groupId, sectionId, what, n);', '      _lcdDoRemoveItemGroup(kind, groupId, sectionId, what, n);')],
  ['lcd-subsection-titles-harness.js', 'the removal stops noting its kind, so the row survives the prune',
    s => s.replace("    _lcdRemoveWholeGroup(boxes[0], sectionId, groupId, kind === 'liturgy', '');", "    _lcdRemoveWholeGroup(boxes[0], sectionId, groupId, kind === 'liturgy', 'scripture');")],
  ['lcd-subsection-titles-harness.js', 'the rail scroll is held after the rebuild instead of before',
    s => s.replace("    if (typeof _lcdRailHoldScroll === 'function') _lcdRailHoldScroll();\r\n    if (typeof updateSlideBgIndicators === 'function') updateSlideBgIndicators();", "    if (typeof updateSlideBgIndicators === 'function') updateSlideBgIndicators();")],
  ['lcd-subsection-titles-harness.js', 'a removal that finds nothing goes ahead anyway',
    s => s.replace("    if (!boxes.length) { showToast('That item is no longer in this section.', 'warning'); return; }", '')],
  ['lcd-subsection-titles-harness.js', 'a subsection falls back to the whole section',
    s => s.replace('    if (!itemBoxes || !itemBoxes.length) itemBoxes = [box];', '    if (!itemBoxes || !itemBoxes.length) itemBoxes = sectionBoxes;')],
  ['lcd-subsection-titles-harness.js', 'a background is written by loop order, not by the slide place it is keyed on',
    s => s.replace('        var i = all.indexOf(b);', '        var i = n;')],
  ['lcd-subsection-titles-harness.js', 'the chooser offers the whole order again',
    s => s.replace("      row('item', 'fa-layer-group', scope.itemName, scope.itemBoxes.length) +", "      row('all', 'fa-globe', 'Every slide', 999) +\r\n      row('item', 'fa-layer-group', scope.itemName, scope.itemBoxes.length) +")],
  ['lcd-subsection-titles-harness.js', 'the Title button stacks a second title instead of replacing',
    s => s.replace('      if (had) parts.shift();', '')],
  ['lcd-subsection-titles-harness.js', 'a title slide stores plain words, which project as a plain line',
    s => s.replace('        content: _slideTitleLine(t)', '        content: t')],
  ['lcd-subsection-titles-harness.js', 'titles written by Apply are never marked in the schedule',
    s => s.replace('    _lcdMarkTitleLines();\r\n  }', '  }')],
  ['lcd-subsection-titles-harness.js', 'a line that stopped being a title keeps the mark',
    s => s.replace("    if (is === el.classList.contains('wo-slide-line--title')) return;", '    if (!is) return;')],
  ['bg-repin-harness.js', 'the indicator counts only button-bearing slides again',
    s => s.replace("      Array.prototype.forEach.call(container.querySelectorAll('.wo-slide-box'), function(box, localIdx) {", "      var _n = 0; Array.prototype.forEach.call(container.querySelectorAll('.wo-slide-box'), function(box) { var localIdx = _n; if (box.querySelector('.wo-slide-bg-btn')) _n++;")],
  ['bg-repin-harness.js', 'the indicator groups by data-section instead of the container',
    s => s.replace("      var sectionId = container.id.replace(/-boxes$/, '');", "      var sectionId = (container.querySelector('.wo-slide-box') || {}).getAttribute ? container.querySelector('.wo-slide-box').getAttribute('data-section') : '';")],
  ['bg-repin-harness.js', 'the indicator stops skipping a slide with no background button',
    s => s.replace('        var btn = box.querySelector(\'.wo-slide-bg-btn\');\r\n        if (!btn) return;', '        var btn = box.querySelector(\'.wo-slide-bg-btn\');')],
  ['bg-repin-harness.js', 'a container whose id is only "-boxes" is treated as a section',
    s => s.replace('      if (!sectionId) return;', '')],
  ['lcd-subsection-titles-harness.js', 'the title colour is dropped from the style',
    s => s.replace('(c ? \'color:\' + c + \';\' : \'\')', '\'\'')],
  ['lcd-subsection-titles-harness.js', 'the rule under the title stays white whatever the colour',
    s => s.replace('\'margin-bottom:0.38em;border-bottom:2px solid \' + rule + \';padding-bottom:0.14em;\' +', '\'margin-bottom:0.38em;border-bottom:2px solid rgba(255,255,255,0.3);padding-bottom:0.14em;\' +')],
  ['lcd-subsection-titles-harness.js', 'a 3-digit hex is read as 6 and the rule comes out NaN',
    s => s.replace('if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];', '')],
  ['lcd-subsection-titles-harness.js', 'any string is taken as a colour, so a style attribute can be broken out of',
    s => s.replace('window._lhcTitleColor = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v)) ? String(v) : \'\';', 'window._lhcTitleColor = String(v || \'\');')],
  ['lcd-subsection-titles-harness.js', '...and the setter stops checking too',
    s => s.replace('window._lhcTitleColor = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(c || \'\')) ? String(c) : \'\';', 'window._lhcTitleColor = String(c || \'\');')],
  ['lcd-subsection-titles-harness.js', 'stored settings replace the defaults again, so a new key is undefined',
    s => s.replace('var was = JSON.parse(stored) || {};\r\n        Object.keys(was).forEach(function(k) { textSettings[k] = was[k]; });', 'textSettings = JSON.parse(stored);')],
  ['lcd-subsection-titles-harness.js', 'the body colour grid is selected unscoped again, so a title swatch can win',
    s => s.replace('var selectedColor = document.querySelector(\'#woColorOptions .wo-color-option.selected\');\r\n    if (selectedColor && selectedColor.dataset.color) {\r\n      textSettings.color = selectedColor.dataset.color;', 'var selectedColor = document.querySelector(\'.wo-color-option.selected\');\r\n    if (selectedColor && selectedColor.dataset.color) {\r\n      textSettings.color = selectedColor.dataset.color;')],
  ['lcd-subsection-titles-harness.js', 'choosing a body colour clears the title row\'s selection',
    s => s.replace('  function selectTextColor(color) {\r\n    document.querySelectorAll(\'#woColorOptions .wo-color-option\').forEach(function(opt) {', '  function selectTextColor(color) {\r\n    document.querySelectorAll(\'.wo-color-option\').forEach(function(opt) {')],
  ['lcd-subsection-titles-harness.js', 'closing without Apply leaves the browsed colour live',
    s => s.replace('window.lhcSetTitleColor(textSettings.titleColor || \'\');', '')],
  ['lcd-subsection-titles-harness.js', 'a renderer goes back to its own hard-coded title style',
    s => s.replace('          var titleText = escapeHtml(t.replace(/^≡ /, \'\').replace(/ ≡$/, \'\'));\r\n          return \'<span style="\' + window.lhcTitleStyle() + \'">\' + titleText + \'</span>\';\r\n        }\r\n        if (t.indexOf(\'— \') === 0) {\r\n          return \'<span style="font-size:0.65em;opacity:0.6;font-style:italic;display:block;margin-top:8px;text-align:right;">\' + escapeHtml(t) + \'</span>\';', '          var titleText = escapeHtml(t.replace(/^≡ /, \'\').replace(/ ≡$/, \'\'));\r\n          return \'<span style="font-family:Cinzel,serif;font-size:1.4em;font-weight:700;display:block;margin-bottom:0.38em;border-bottom:2px solid rgba(255,255,255,0.3);padding-bottom:0.14em;">\' + titleText + \'</span>\';\r\n        }\r\n        if (t.indexOf(\'— \') === 0) {\r\n          return \'<span style="font-size:0.65em;opacity:0.6;font-style:italic;display:block;margin-top:8px;text-align:right;">\' + escapeHtml(t) + \'</span>\';')],
  ['lcd-subsection-titles-harness.js', 'the em spacing goes back to fixed pixels',
    s => s.replace('\'margin-bottom:0.38em;border-bottom:2px solid \' + rule + \';padding-bottom:0.14em;\' +\r\n         (c ? \'color:\' + c + \';\' : \'\');', '\'margin-bottom:8px;border-bottom:2px solid \' + rule + \';padding-bottom:4px;\' +\r\n         (c ? \'color:\' + c + \';\' : \'\');')],
  ['lcd-subsection-titles-harness.js', 'the Slide Title Colour row loses gold',
    s => s.replace('data-color="#d4af37" onclick="WO.selectTitleColor(\'#d4af37\')"', 'data-color="#ffffff" onclick="WO.selectTitleColor(\'#ffffff\')"')],
  ['lcd-subsection-titles-harness.js', 'Apply stops sending the slide again, so the wall keeps the old colour',
    s => s.replace('      var _selBox = document.querySelector(\'.wo-slide-box.selected\');\r\n      if (_selBox) { _lcdProjected = null; selectSlideBox(_selBox); }', '      var _selBox = document.querySelector(\'.wo-slide-box.selected\');')],
  ['lcd-subsection-titles-harness.js', 'Apply goes back to _lcdReproject, which no-ops for a colour change',
    s => s.replace('      if (_selBox) { _lcdProjected = null; selectSlideBox(_selBox); }', '      if (_selBox) { _lcdReproject(); }')],
  ['lcd-subsection-titles-harness.js', 'the re-send keeps _lcdProjected, so the unchanged-words shortcut wins',
    s => s.replace('if (_selBox) { _lcdProjected = null; selectSlideBox(_selBox); }', 'if (_selBox) { selectSlideBox(_selBox); }')],
  ['liturgy-builder-harness.js', 'the fill reads a tidied note as another passage, and puts a reading taken out back',
    s => s.replace("var norm = function(s) { return String(s || '').toLowerCase().replace(/[\\u2013\\u2014]/g, '-').trim().replace(/^psalms\\b/, 'psalm').replace(/\\s+/g, ''); };", "var norm = function(s) { return String(s || '').trim().replace(/\\s+/g, ' ').toLowerCase(); };")],
  ['liturgy-book-log-harness.js', 'a reading changed never reaches the Roster',
    s => s.replace("return LiturgyModule.setReading(iso, role, ref).then(function() { return true; }, function(e) {", "return Promise.resolve(false).then(function() { return false; }, function(e) {")],
  ['liturgy-book-log-harness.js', 'the Roster refusing a reading is ignored and the order changes anyway',
    s => s.replace("throw _woSayErr('Could not change the Roster (' + ((e && e.message) || 'no answer') + '), so nothing was changed.');", "return false;")],
  ['liturgy-book-log-harness.js', 'a past service\'s reading is written to the Roster',
    s => s.replace("if (!role || !order || !_woOrderIsUpcoming(order)) return Promise.resolve(false);", "if (!role || !order) return Promise.resolve(false);")],
  ['liturgy-book-log-harness.js', 'an added reading lands at the end, out of the readings\' order',
    s => s.replace("return after ? { after: after } : before ? { before: before } : {};", "return {};")],
  ['liturgy-book-log-harness.js', 'an added reading ignores the section named for it',
    s => s.replace("var at = _woReadingSecs(list)[role] || secId;", "var at = secId;")],
  ['liturgy-book-log-harness.js', 'a double tap on a part\'s name goes to its page instead of renaming it',
    s => s.replace("if (ren && _lb2ITap && _lb2ITap.id === id && now - _lb2ITap.at < 400) {", "if (false) {")],
  ['liturgy-book-log-harness.js', 'the log never saves over a sitting\'s file',
    s => s.replace("    if (where !== undefined && (sit.where || '') !== (where || '')) return 'new';\r\n    return 'over';", "    return 'new';")],
  ['liturgy-book-log-harness.js', 'the order as it was before the log began is never kept',
    s => s.replace("var first = (!latest && _ologBase[id] && !lhcJsonSame(_ologBase[id], data))", "var first = (false && _ologBase[id])")],
  ['liturgy-book-log-harness.js', 'a copy saved by hand breaks the sitting',
    s => s.replace("sb.from('order_logs').select('id').eq('order_id', id).neq('kind', 'manual')", "sb.from('order_logs').select('id').eq('order_id', id)")],
  ['liturgy-book-log-harness.js', 'a restore puts back the songs\' old words over the music team\'s',
    s => s.replace("        var c = cur[it.id];\r\n        if (c) {", "        var c = null;\r\n        if (c) {")],
  ['liturgy-book-log-harness.js', 'a restore does not keep the liturgy as it is now first',
    s => s.replace("        if (!_ologLast[o.id]) { _ologLast[o.id] = _ologNowData(); _ologSitSet(o.id, null); }\r\n        return _ologWrite(o.id);\r\n      }).then(function(kept) {", "      }).then(function() { return true; }).then(function(kept) {")],
  ['liturgy-book-log-harness.js', 'what restoring changes leaves out the songs that would go',
    s => s.replace("Object.keys(cG).forEach(function(id) { if (!vG[id]) out.push({ k: 'go', t: 'The song ' + q(cG[id].title || 'Song') + ' goes' }); });", "")],
  ['liturgy-book-log-harness.js', 'the saves are no longer handed to the change log',
    s => s.replace("          _ologAfterSave(result.id, orderPayload);\r\n", "")],
  ['liturgy-book-log-harness.js', 'a restore rewrites the Roster\'s readings that are already the same',
    s => s.replace("if (v) { if (_woRefKey(v) !== _woRefKey(r)) put.push({ role: role, ref: v }); }", "if (v) { put.push({ role: role, ref: v }); }")],
  ['lcd-subsection-titles-harness.js', 'a swatch named Purple goes back to showing green',
    s => s.replace('data-color="#ba68c8" onclick="WO.selectTextColor(\'#ba68c8\')" style="background:#ba68c8" title="Purple"', 'data-color="#46bc85" onclick="WO.selectTextColor(\'#46bc85\')" style="background:#46bc85" title="Purple"')],
  ['lcd-subsection-titles-harness.js', 'a swatch named Light Purple goes back to showing pale green',
    s => s.replace('data-color="#e1bee7" onclick="WO.selectTextColor(\'#e1bee7\')" style="background:#e1bee7" title="Light Purple"', 'data-color="#d9eee4" onclick="WO.selectTextColor(\'#d9eee4\')" style="background:#d9eee4" title="Light Purple"')],
  ['lcd-subsection-titles-harness.js', 'a swatch named Blue is given an orange',
    s => s.replace('data-color="#64b5f6" onclick="WO.selectTextColor(\'#64b5f6\')" style="background:#64b5f6" title="Blue"', 'data-color="#ff7043" onclick="WO.selectTextColor(\'#ff7043\')" style="background:#ff7043" title="Blue"')],
  ['score-read-harness.js', 'a chord is placed on a syllable only when exactly over it, so most become held notes',
    s => s.replace("if (d <= Math.max(8, here[j].w * 0.4) && d < bestD) { best = here[j]; bestD = d; }", "if (d <= Math.max(1, here[j].w * 0.05) && d < bestD) { best = here[j]; bestD = d; }")],
  ['score-read-harness.js', 'the hole a sharp left no longer joins a root to its suffix ("F m7")',
    s => s.replace("      if (hole && ((/^[A-G]$/.test(prev.s) && ", "      if (false && ((/^[A-G]$/.test(prev.s) && ")],
  ['score-read-harness.js', 'every hole before a number is read as a flat (D2(b4))',
    s => s.replace("out += (num === 4 || num === 11) ? '#' : (num === 5 ? (minor7 ? 'b' : '#') : 'b');", "out += 'b';")],
  ['score-read-harness.js', 'a slash bass is spelt by the key, not as the chord tone it is',
    s => s.replace("var sp = tones[off] != null ? spellIn(m[3], tones[off] % 12) : keyAcc(m[3]);", "var sp = keyAcc(m[3]);")],
  ['score-read-harness.js', 'E# and B# count for a sharp key as much as F# does',
    s => s.replace("      if (/^[EB]\\u0001/.test(chords[o].name) && acc === '#') odd++;\r\n", "")],
  ['score-read-harness.js', 'a tie between keys ignores the key the song ends and starts in',
    s => s.replace("var rank = score * 4 + (key === last ? 2 : 0) + (key === first ? 1 : 0);", "var rank = score * 4;")],
  ['score-read-harness.js', 'a long chord on a short word is left over the next word',
    s => s.replace("if (end >= lyric.length + 3 || w.syls[0].on.length) start = Math.max(start, end);", "if (w.syls[0].on.length) start = Math.max(start, end);")],
  ['score-read-harness.js', 'a run of chords after the last word stays on the words\' line',
    s => s.replace("if (lastOfLine && s.after.length > 3) { tail = s.after; continue; }", "if (false) { tail = s.after; continue; }")],
  ['score-read-harness.js', 'a full stop no longer ends a line',
    s => s.replace("if (stop || comma || last.after.length > 3) { lines.push(cur); cur = []; }", "if (comma || last.after.length > 3) { lines.push(cur); cur = []; }")],
  ['score-read-harness.js', 'a verse of eight lines is one slide',
    s => s.replace("if (more >= 2 && lines.length > 4 && ((run >= 3 && ", "if (false && lines.length > 4 && ((run >= 3 && ")],
  ['score-read-harness.js', 'the second verse does not borrow the pickup printed on the first verse\'s row',
    s => s.replace("first.rows[q] = borrowed.concat(first.rows[q]);", "first.rows[q] = first.rows[q];")],
  ['score-read-harness.js', 'the first ending keeps the next verse\'s pickup in the chorus',
    s => s.replace("chorus.passes = [_lhcScCutPickup(_lhcScAttach(common.concat(end1)), common.filter(function(x) { return !x.c; }).length),", "chorus.passes = [_lhcScAttach(common.concat(end1)),")],
  ['score-read-harness.js', 'the chorus after the D.S. runs past "To Coda"',
    s => s.replace("chorus.systems.forEach(function(sy) { if (sy.toCoda && codaAt == null) codaAt = sy.k; });", "")],
  ['score-read-harness.js', 'a chord sheet is read as a score when its words sit a line under its chords',
    s => s.replace("  if (staffed < 2) return no('this is not a score with words under a staff');", "")],
  ['score-read-harness.js', 'the slide keeps the room the chart opened between words',
    s => s.replace("currentSlide.lines.push(wasUnder ? trimmed.replace(/[ \\t]{2,}/g, ' ') : trimmed);", "currentSlide.lines.push(trimmed);")],
  ['score-read-harness.js', 'the scanner never tries a PDF as a score',
    s => s.replace("var score = window.lhcScoreRead(items, {});", "var score = { ok: false };")],
  ['score-read-harness.js', 'a chord over the gap after a held note is taken for one sung on the syllable nearby',
    s => s.replace("if (d <= Math.max(8, here[j].w * 0.4) && d < bestD) { best = here[j]; bestD = d; }", "if (d <= Math.max(30, here[j].w * 0.4) && d < bestD) { best = here[j]; bestD = d; }")],
  ["builder-doc-look-harness.js", "a slide naming its own speakers no longer starts afresh",
    s => s.replace("      if (rows.some(function(r) { return _LBD_SPK.test(r); })) spk = '';\r\n      return rows.map(function(raw) {", "      return rows.map(function(raw) {")],
  ["builder-doc-look-harness.js", "a name with no words after it carries on anyway",
    s => s.replace("        if (who) spk = text ? who : '';\r\n        return { blank: false,", "        if (who) spk = who;\r\n        return { blank: false,")],
  ["builder-doc-look-harness.js", "formatting over a line break is not opened again on the next line",
    s => s.replace("        cur = stack.map(function(o) { return o.open; }).join('');", "        cur = '';")],
  ["builder-doc-look-harness.js", "the cursor's place no longer counts a line's block",
    s => s.replace("            if (/^(DIV|P|LI)$/.test(c.tagName) && any && !nl) {", "            if (false) {")],
  ["builder-doc-look-harness.js", "words are set again under the cursor",
    s => s.replace("      if (!ed || ed === document.activeElement || !(n >= 0) || n >= lay.html.length) return;", "      if (!ed || !(n >= 0) || n >= lay.html.length) return;")],
  ["builder-doc-look-harness.js", "the overview is not drawn",
    s => s.replace("              _lbdOverviewHtml(list) +\r\n", "")],
  ["builder-doc-look-harness.js", "a device keeps the view it was left on, never starting on Full text",
    s => s.replace("&& p.docV === 1) _lbdView = p.view;", ") _lbdView = p.view;")],
  ["builder-doc-look-harness.js", "a song's words are never shown",
    s => s.replace("    var words = _lbdView === 'document' ? _lbdSongWordsHtml(s) : '';", "    var words = '';")],
  ["builder-doc-look-harness.js", "the people's lines are not marked bold",
    s => s.replace("var cls = 'lbw-ln' + (col[n] ? ' is-col' : '') + (r.people ? ' is-ppl' : ''), body = h", "var cls = 'lbw-ln' + (col[n] ? ' is-col' : ''), body = h")],
  ["builder-doc-look-harness.js", "a phone's tapped section is handed back at the first pixel of scroll",
    s => s.replace("      if (_lbdTapY != null && Math.abs((window.scrollY || 0) - _lbdTapY) < 60) return;\r\n", "")],
  ["builder-doc-look-harness.js", "a reading's verse numbers are not marked",
    s => s.replace("      if (verses) body = _lbdVerseMarks(body);\r\n", "")],
  ["builder-doc-look-harness.js", "a phone shows every section's tools at once",
    s => s.replace(".lbw--sm .lbw-page .lbw-sec:not(.is-current) > .lbw-h .lbw-tools, .lbw--sm .lbw-page .lbw-el:not(.is-current) > .lbw-tools { display: none; }\r\n", "")],
  ["builder-doc-look-harness.js", "the speakers' column has no ceiling",
    s => s.replace("    return 'min(var(--lbw-colmax, 30%), max(2.5em, ' + em + 'em))';", "    return 'max(2.5em, ' + em + 'em)';")],
  ["builder-doc-look-harness.js", "the overview's rows fall back to the app's button face",
    s => s.replace("\r\n.lbw .lbw-ov-row {\r\n", "\r\n.lbw-ov-row {\r\n")],
  ['score-read-harness.js', 'a sharp printed raised above a chord is ignored (F where the page has F#)',
    s => s.replace("        if (hits.length !== ax.toks.length) continue;", "        continue;")],
  ['score-read-harness.js', 'a raised accidental is kept as a chord of its own instead of going onto its letter',
    s => s.replace("    if (t.acc) {", "    if (false) {")],
  ['score-read-harness.js', 'an accidental on a bass falls to the number rule and comes out flat (D/Fb)',
    s => s.replace("        out += ch; continue;                                // after a bass: below\r\n", "")],
  ['score-read-harness.js', 'a bass alone ("/G") is no chord, and is dropped',
    s => s.replace("return _LHC_SC_CHORD.test(t) || /^\\/[A-G][#b]?$/.test(t);", "return _LHC_SC_CHORD.test(t);")],
  ['score-read-harness.js', 'a stack labelled with verses already sung is taken for new verses',
    s => s.replace("else if (sec.n >= 2 && verseNo && labs.every(", "else if (false && labs.every(")],
  ['score-read-harness.js', 'every verse sings the refrain\'s first row, the last one too',
    s => s.replace("refrain.refrainOf.forEach(function(list, q) { if (list.indexOf(sec.verses[r]) >= 0) rr = q; });", "")],
  ['score-read-harness.js', '"1-3." is verses 1 and 3 only',
    s => s.replace("for (var w = from + 1; w <= v && w - from <= 12; w++) list.push(w);", "list.push(v);")],
  ['score-read-harness.js', 'a hymn\'s ; and : are not places to break a slide',
    s => s.replace("var stopRe = /[.!?;:][\"'\\u2019\\u201d)\\]]*$/;", "var stopRe = /[.!?][\"'\\u2019\\u201d)\\]]*$/;")],
  ['score-read-harness.js', 'a comma never breaks a slide, so six lines of commas go up as one',
    s => s.replace("&& run + more > 4 && !soon;", "&& false;")],
  ['score-read-harness.js', 'the refrain shares its verse\'s slide even when the two run past four lines',
    s => s.replace("body.concat(counted > 4 && body.length && refr.length ? [''] : [], refr)", "body.concat(refr)")],
  ['score-read-harness.js', 'transposing a song leaves "/G" where it was',
    s => s.replace("if (bassOnly) return pre + '/' + transposeChord(bassOnly[1], semitones) + suf;", "if (bassOnly) return token;")],
  ['score-read-harness.js', 'the Songbook\'s key change leaves "/G" where it was',
    s => s.replace("return bi < 0 ? token : pre + '/' + (useFlats ? FLATS : SHARPS)[((bi + semitones) % 12 + 12) % 12] + suf;", "return token;")],
  ["liturgy-book-design-harness.js", "words formatted in the book are written onto the LCD's slide too",
    s => s.replace("    if (keep) next[key] = { t: text, h: h };", "    if (keep) { next[key] = { t: text, h: h }; if (sl) sl.richHtml = h; }")],
  ["liturgy-book-design-harness.js", "the page's formatting outlives a change to the words",
    s => s.replace("return { content: c, richHtml: (d && d.t === c && d.h) ? d.h : (s && s.richHtml) || null };", "return { content: c, richHtml: (d && d.h) ? d.h : (s && s.richHtml) || null };")],
  ["liturgy-book-design-harness.js", "a colour from the template is written into the page unchecked",
    s => s.replace("        f: _ldocFont(o.f) ? o.f : b.f, s: _ldocNum(o.s, 6, 72, b.s), c: _ldocColour(o.c, b.c),", "        f: _ldocFont(o.f) ? o.f : b.f, s: _ldocNum(o.s, 6, 72, b.s), c: o.c || b.c,")],
  ["liturgy-book-design-harness.js", "a picture is taken from any address, not only https",
    s => s.replace("function _ldocUrl(u) { return /^https:\\/\\/", "function _ldocUrl(u) { return /^https?:\\/\\/")],
  ["liturgy-book-design-harness.js", "a heading at a page's foot is left there, away from what it heads",
    s => s.replace("          while (k - 1 > i && bl[k - 1].keep) k--;", "          ")],
  ["liturgy-book-design-harness.js", "a block taller than a page carries its headings on to a page of their own",
    s => s.replace("        else if (bl[j].b - bl[j].t > H) cut = lim;", "        else if (false) cut = lim;")],
  ["liturgy-book-design-harness.js", "the printed pages carry the book's tools",
    s => s.replace("    h += _ldocBodyHtml(m, D, pics, { edit: false, live: !!m.live, fl: fl });", "    h += _ldocBodyHtml(m, D, pics, { edit: true, live: !!m.live, fl: fl });")],
  ["liturgy-book-design-harness.js", "a picture goes after the first part of its section, not the one it was put after",
    s => s.replace("return (pics || []).filter(function(p) { return p.sec === secId && p.after === after && !placed[p.id]; })", "return (pics || []).filter(function(p) { return p.sec === secId && !placed[p.id]; })")],
  ["liturgy-book-design-harness.js", "an order with no design gets other margins in Word",
    s => s.replace("    var M = (X && X.mar) || 1247;", "    var M = (X && X.mar) || 1440;")],
  ["liturgy-book-design-harness.js", "the speakers keep the export's green in a designed Word document",
    s => s.replace("color: (X && X.spk) || '14532D' })", "color: '14532D' })")],
  ["liturgy-book-design-harness.js", "the page's formatting of a part taken out of the order is kept for ever",
    s => s.replace("    Object.keys(dt).forEach(function(k) { if (k !== key && ids[k.replace(/#\\d+$/, '')]) next[k] = dt[k]; });", "    Object.keys(dt).forEach(function(k) { if (k !== key) next[k] = dt[k]; });")],
  ["liturgy-book-design-harness.js", "the overview left out is printed anyway",
    s => s.replace("    if (D.ov !== 'off' && m.sections.length) {", "    if (m.sections.length) {")],
  ["liturgy-book-design-harness.js", "a page border chosen never reaches Word",
    s => s.replace("    if (D.bd.page.k !== 'none') {", "    if (false) {")],
  ["liturgy-book-design-harness.js", "a page break before a part is lost in Word",
    s => s.replace("        if (brk('p:' + p.id)) body += PB;", "        ")],
  ["liturgy-book-design-harness.js", "words given a web font on the page lose it in the PDF",
    s => s.replace("    _ldocXf(D, h);", "    ")],
  ["liturgy-book-design-harness.js", "the alignment chosen never reaches the page",
    s => s.replace("        p + 'a:' + s.al + ';' + p + 'j:' + J[s.al] + ';';", "        p + 'a:left;' + p + 'j:flex-start;';")],
  ["liturgy-book-design-harness.js", "a floating object's colour is written into the page unchecked",
    s => s.replace("        fill: pic || ln || f.fill === '' ? '' : _ldocColour(f.fill, '#f7efdc'),", "        fill: pic || ln || f.fill === '' ? '' : (f.fill || '#f7efdc'),")],
  ["liturgy-book-design-harness.js", "an object pinned to a part is drawn in its section's heading instead",
    s => s.replace("        key = s ? 'p:' + s.id + '|' + id : own ? 's:' + own.id : 'h';", "        key = own ? 's:' + own.id : 'h';")],
  ["liturgy-book-design-harness.js", "an object's top is a per cent of the height, not of the width",
    s => s.replace("      ' style=\"left:' + pc(f.x) + ';margin-top:' + pc(f.y) + ';width:' + pc(f.w) + ';padding-top:' + pc(f.h) + (o.edit ? ';z-index:'", "      ' style=\"left:' + pc(f.x) + ';top:' + pc(f.y) + ';width:' + pc(f.w) + ';padding-top:' + pc(f.h) + (o.edit ? ';z-index:'")],
  ["liturgy-book-design-harness.js", "a picture kept to its shape is stretched by its corner",
    s => s.replace("      if (o.keep && (E || W) && (N || S) && f0.w > 0 && f0.h > 0) {", "      if (false) {")],
  ["liturgy-book-design-harness.js", "a side dragged drags the side across with it",
    s => s.replace("      if (W) x = f0.x + f0.w - w;", "      ")],
  ["liturgy-book-design-harness.js", "a page is cut through the line an object starts beside",
    s => s.replace("              if (bl[q].b > bl[j].t + 0.5) k = q;", "              ")],
  ["liturgy-book-design-harness.js", "an object taller than a page cuts the words where the page ends",
    s => s.replace("        else if (bl[j].fl && bl[j].b - bl[j].t > H) { bl.splice(j, 1); n--; continue; }", "        ")],
  ["liturgy-book-design-harness.js", "an object hanging past the words makes a page of its own",
    s => s.replace("    bl.forEach(function(x) { if (!x.fl && x.b > end) end = x.b; });", "    bl.forEach(function(x) { if (x.b > end) end = x.b; });")],
  ["liturgy-book-design-harness.js", "an object on paper is drawn on the page before the one its top falls on",
    s => s.replace("    (cuts || []).forEach(function(c, n) { if (c[0] <= t + 0.5) i = n; });", "    (cuts || []).forEach(function(c, n) { if (c[1] <= t + 0.5) i = n; });")],
  ["liturgy-book-design-harness.js", "an object dropped somewhere else stays pinned to where it was",
    s => s.replace("      if (re) { f.at = re.at; f.sec = re.sec; f.y = re.y; }", "      ")],
  ["liturgy-book-design-harness.js", "the printed pages carry the objects' handles",
    s => s.replace("    var fl = _ldocFloatsHtml(m, _ldocFloatsOf({ docFloats: m.floats }), {}), h = _ldocHeadHtml(m, D, fl.h);", "    var fl = _ldocFloatsHtml(m, _ldocFloatsOf({ docFloats: m.floats }), { edit: true }), h = _ldocHeadHtml(m, D, fl.h);")],
  ["liturgy-book-design-harness.js", "Word puts an object meant to be behind the words in front of them",
    s => s.replace("relativeHeight=\"' + ((f.z === 'back' ? 1024 : 251659264) + 2 * (f.o || 0) + 2) + '\" behindDoc=\"' + (f.z === 'back' ? 1 : 0) + '\"", "relativeHeight=\"' + ((f.z === 'back' ? 1024 : 251659264) + 2 * (f.o || 0) + 2) + '\" behindDoc=\"0\"")],
  ["liturgy-book-design-harness.js", "Word leaves a shape's fill out",
    s => s.replace("      var fill = f.k !== 'line' && f.fill ? '<a:solidFill>", "      var fill = false ? '<a:solidFill>")],
  ["liturgy-book-design-harness.js", "Word uses the Word shapes' prefix without declaring it",
    s => s.replace(" xmlns:wps=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"';", "';")],
  ["liturgy-book-design-harness.js", "Word loses the objects of a part with no heading",
    s => s.replace("        if (flp) { if (ps.length) ps[0][1] = flp + ps[0][1]; else body += P('LbdBody', flp); }", "        ")],
  ["liturgy-book-design-harness.js", "Undo forgets the floating objects",
    s => s.replace("[['docDesign', 'd'], ['docPics', 'p'], ['docText', 't'], ['docFloats', 'f']].forEach(function(kv) {", "[['docDesign', 'd'], ['docPics', 'p'], ['docText', 't']].forEach(function(kv) {")],
  // A copy follows its library song; the builder's overview moved, removed and added to; a double rule after the overview (gotcha 149).
  ["library-follow-harness.js", "a past service takes the library's words too",
    s => s.replace("    return _woOrderIsUpcoming(currentOrderData);\r\n  }\r\n  function _woLibFollow(", "    return true;\r\n  }\r\n  function _woLibFollow(")],
  ["library-follow-harness.js", "a copy's own words are written over by the library's",
    s => s.replace("if (lw && lw !== had && !_svlOwnWords(e, m.lyrics))", "if (lw && lw !== had)")],
  ["library-follow-harness.js", "a title put right in the library stays wrong in the order",
    s => s.replace("    if (String(m.title || '').trim() && String(e.title || '') !== String(m.title)) { p.title = String(m.title); n++; }\r\n", "")],
  ["library-follow-harness.js", "the old words' formatting is kept over the new words",
    s => s.replace("    e.richLyrics = null;\r\n    if (e.customRichLyrics)", "    if (e.customRichLyrics)")],
  ["library-follow-harness.js", "the slides do not follow words taken from the library",
    s => s.replace("    _woWordsFollow(e, before);\r\n    if ($('lcdCompactRail'))", "    if ($('lcdCompactRail'))")],
  ["library-follow-harness.js", "a title or words taken are never saved with the order",
    s => s.replace("      if (words) autoSaveOrder();\r\n", "")],
  ["library-follow-harness.js", "the builder is not drawn again when the library changes under it",
    s => s.replace("        if (_lbdIsActive()) lbdRender();\r\n        _lb2Rerender(false);", "        _lb2Rerender(false);")],
  ["library-follow-harness.js", "the overview's bin does nothing",
    s => s.replace("      case 'ov-del': lbdRemoveSection(btn.getAttribute('data-ov-sec')); break;\r\n", "")],
  ["library-follow-harness.js", "a row dropped before another lands after it",
    s => s.replace("      moved = next ? _lbdMoveSectionTo(d.id, next.getAttribute('data-ov-li'), false)", "      moved = next ? _lbdMoveSectionTo(d.id, next.getAttribute('data-ov-li'), true)")],
  ["library-follow-harness.js", "a row let go where it was still moves",
    s => s.replace("    if (drop && i >= 0 && i !== d.from) {\r\n      var next = lis[i + 1], prev = lis[i - 1];", "    if (drop && i >= 0) {\r\n      var next = lis[i + 1], prev = lis[i - 1];")],
  ["library-follow-harness.js", "a drag cancelled still moves the section",
    s => s.replace("  function _lbdOvCancel() { _lbdOvEnd(false); }", "  function _lbdOvCancel() { _lbdOvEnd(true); }")],
  ["library-follow-harness.js", "nothing adds a section before the first row",
    s => s.replace("        (i ? '' : ins(0, true, 'before')) + ins(i + 1, false, 'after') +", "        ins(i + 1, false, 'after') +")],
  ["library-follow-harness.js", "the overview's grip is taken for a section's",
    s => s.replace("    if (og) { _lbdOvDown(e, og); return; }", "    if (false) { _lbdOvDown(e, og); return; }")],
  ["library-follow-harness.js", "the printed pages have no double rule after the overview",
    s => s.replace("      }).join('') + '</tbody></table><div class=\"ldoc-ov-end ldoc-b\" aria-hidden=\"true\"></div></div>';", "      }).join('') + '</tbody></table></div>';")],
  ["library-follow-harness.js", "the double rule goes over a page alone, without the last row",
    s => s.replace("(i === last ? ' ldoc-keep' : '')", "''")],
  ["library-follow-harness.js", "Word has no double rule after the overview",
    s => s.replace("      '<w:p><w:pPr><w:pBdr><w:top w:val=\"double\" w:sz=\"24\" w:space=\"1\" w:color=\"' + ((X && X.gold) || 'B88E2F') + '\"/></w:pBdr><w:spacing w:before=\"200\" w:after=\"0\"/></w:pPr></w:p>' +\r\n", "")],
  // Canva-like objects in the book and the builder, the builder designed (gotcha 150).
  ["objects-canva-harness.js", "a colour picked is always called Black",
    s => s.replace("      if (!best || d < best.d) best = { d: d, n: p[1] };", "      if (!best) best = { d: d, n: p[1] };")],
  ["objects-canva-harness.js", "a shape's words are kept on a picture and a line too",
    s => s.replace("t: pic || ln ? '' : _ldocFlText(f.t), tf:", "t: _ldocFlText(f.t), tf:")],
  ["objects-canva-harness.js", "any object has arrow ends, not only a line",
    s => s.replace("a1: ln && /^(arrow|dot)$/.test(f.a1) ? f.a1 : '',", "a1: /^(arrow|dot)$/.test(f.a1) ? f.a1 : '',")],
  ["objects-canva-harness.js", "every object forgets its place in the stack",
    s => s.replace("        o: i\r\n      };", "        o: 0\r\n      };")],
  ["objects-canva-harness.js", "Forward and Backward never cross the words",
    s => s.replace("out.forEach(function(x, n) { if (x === W) return; var c = Object.assign({}, x); c.z = n < nw ? 'back' : 'front'; res.push(c); });", "out.forEach(function(x, n) { if (x === W) return; var c = Object.assign({}, x); res.push(c); });")],
  ["objects-canva-harness.js", "Forward steps over an object it does not touch only one place",
    s => s.replace("    var hits = function(x) { return x === W || !ov || ov(me.id, x.id); };", "    var hits = function(x) { return true; };")],
  ["objects-canva-harness.js", "Forward does nothing",
    s => s.replace("    else if (how === 'forward') { for (j = i + 1; j < seq.length; j++) if (hits(seq[j])) { at = j + 1; break; } }", "    else if (how === 'forward') { }")],
  ["objects-canva-harness.js", "a press picks the first object, not the one on top",
    s => s.replace("      if (!best || c.z >= best.z) best = c;", "      if (!best) best = c;")],
  ["objects-canva-harness.js", "a line is picked anywhere in its box",
    s => s.replace("        if (!a || _ldocFlSegDist(x, y, a) > Math.max(7, (c.lw || 0) / 2 + 5)) return;", "        if (!a) return;")],
  ["objects-canva-harness.js", "a press on the words picks the object behind them",
    s => s.replace("    if (!deep && _ldocOnText(t, x, y)) return '';\r\n", "")],
  ["objects-canva-harness.js", "a shape's words are written into the page unmade-safe",
    s => s.replace("_ldocEsc(f.t || '').replace(/\\n/g, '<br>')", "String(f.t || '').replace(/\\n/g, '<br>')")],
  ["objects-canva-harness.js", "a shape's fill covers its words",
    s => s.replace("    return h + _ldocFlTextHtml(f);\r\n  }", "    return _ldocFlTextHtml(f) + h;\r\n  }")],
  ["objects-canva-harness.js", "the printed pages carry the picked object's frame",
    s => s.replace("      (o.edit && o.sel ? _ldocFlSelHtml(f) : '');", "      (o.sel ? _ldocFlSelHtml(f) : '');")],
  ["objects-canva-harness.js", "an object behind the words is drawn in front of them on the screen",
    s => s.replace("  function _ldocFlZ(f) { return f.z === 'back' ? Math.min(-1, -1000 + (f.o || 0)) : 10 + (f.o || 0); }", "  function _ldocFlZ(f) { return 10 + (f.o || 0); }")],
  ["objects-canva-harness.js", "a box with no fill and no border is not called a text box",
    s => s.replace("    if (f.k === 'rect' && !f.fill && !(f.line && f.lw > 0)) return 'text';\r\n", "")],
  ["objects-canva-harness.js", "Word drops the words in a shape",
    s => s.replace("        (f.t ? _ldocDocxFlText(f, opt && opt.font) + '<wps:bodyPr", "        (false ? _ldocDocxFlText(f, opt && opt.font) + '<wps:bodyPr")],
  ["objects-canva-harness.js", "Word drops a line's ends",
    s => s.replace("(f.a1 ? '<a:headEnd type=\"' + (f.a1 === 'dot' ? 'oval' : 'triangle') + '\"/>' : '')", "''")],
  ["objects-canva-harness.js", "Word stacks every object at one height",
    s => s.replace("+ 2 * (f.o || 0) + 2) + '\" behindDoc=", "+ 2) + '\" behindDoc=")],
  ["objects-canva-harness.js", "a text box left empty stays on the page",
    s => s.replace("    if (keep && f && !t && _ldocFlKind(Object.assign({}, f, p)) === 'text') { _ldocFlRemove(ty.id, true); return; }\r\n", "")],
  ["objects-canva-harness.js", "a shape's words keep the cursor after Done typing",
    s => s.replace("    ty.box.removeAttribute('contenteditable');\r\n", "")],
  ["objects-canva-harness.js", "the book's objects are looked for in the builder",
    s => s.replace("    if (_lb2Open()) {\r\n      var b = $('lb2Body');", "    if (false) {\r\n      var b = $('lb2Body');")],
  ["objects-canva-harness.js", "an object on a song in the builder is not drawn",
    s => s.replace("    return sec ? sec.querySelector('.lbw-el[data-item=\"' + id + '\"], .lbw-el[data-song=\"' + id + '\"]') : null;", "    return sec ? sec.querySelector('.lbw-el[data-item=\"' + id + '\"]') : null;")],
  ["objects-canva-harness.js", "the builder never draws its objects",
    s => s.replace("    _lbdBindHeads(host);\r\n    _lbdFlMount();\r\n", "    _lbdBindHeads(host);\r\n")],
  ["objects-canva-harness.js", "the builder's page does not follow the Design panel's sliders until let go",
    s => s.replace("        if (!inBook) { page.setAttribute('data-ld', '1'); if (flx) page.style.setProperty('--lbw-flx', flx); }\r\n", "")],
  ["objects-canva-harness.js", "a pop-up stays open, misplaced, when the window changes size",
    s => s.replace("        window.addEventListener('resize', _ldocPopClose);\r\n", "")],
  ["objects-canva-harness.js", "the builder takes a press on an object as a press on its words",
    s => s.replace("    host.addEventListener('pointerdown', _ldocFlDown, true);", "    host.addEventListener('pointerdown', function() {}, true);")],
  // An object under the words always reached: the card, Alt+click, Elements' list, see-through tints (gotcha 151).
  ["objects-canva-harness.js", "Elements lists the objects behind the words before those in front",
    s => s.replace("    return lay('front').concat(lay('back'));", "    return lay('back').concat(lay('front'));")],
  ["objects-canva-harness.js", "Elements never lists the objects already on the page",
    s => s.replace("    if (all.length) {\r\n      items.push('-', { label: 'On the page", "    if (false) {\r\n      items.push('-', { label: 'On the page")],
  ["objects-canva-harness.js", "Elements does not say which objects are behind the words",
    s => s.replace("_ldocFlName(f, fs) + (f.z === 'back' ? ' (behind the words)' : '')", "_ldocFlName(f, fs)")],
  ["objects-canva-harness.js", "an object chosen from Elements is not picked",
    s => s.replace("run: function() { _ldocFlPickGo(f.id); } });", "run: function() {} });")],
  ["objects-canva-harness.js", "Alt+click on words still goes to the words",
    s => s.replace("    if (!deep && _ldocOnText(t, x, y)) return '';", "    if (_ldocOnText(t, x, y)) return '';")],
  ["objects-canva-harness.js", "the press never passes Alt on",
    s => s.replace("_ldocFlHitAt(h, t, e.clientX, e.clientY, !!(e.altKey || e.ctrlKey || e.metaKey))", "_ldocFlHitAt(h, t, e.clientX, e.clientY, false)")],
  ["objects-canva-harness.js", "the card offers objects in front of the words too",
    s => s.replace("return c.z <= 0 && _ldocFlPick([c], x, y); }).sort(", "return _ldocFlPick([c], x, y); }).sort(")],
  ["objects-canva-harness.js", "the card lists the bottom object first",
    s => s.replace(".sort(function(a, b) { return b.z - a.z; }).map(function(c) { return c.id; });", ".sort(function(a, b) { return a.z - b.z; }).map(function(c) { return c.id; });")],
  ["objects-canva-harness.js", "a press on words never notes what is under them",
    s => s.replace("      if (under.length) _ldocFlPend = { ids: under, x: e.clientX, y: e.clientY, at: Date.now() };\r\n", "")],
  ["objects-canva-harness.js", "a tap never brings the card",
    s => s.replace("        setTimeout(function() { _ldocFlHintShow(p.ids, cx, cy); }, 0);\r\n", "")],
  ["objects-canva-harness.js", "a drag over the words brings the card",
    s => s.replace("Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) < 12", "true")],
  ["objects-canva-harness.js", "Change it on the card picks nothing",
    s => s.replace("      _ldocFlHintHide();\r\n      _ldocFlPickGo(id);\r\n", "      _ldocFlHintHide();\r\n")],
  ["objects-canva-harness.js", "the card never goes by itself",
    s => s.replace("    _ldocFlHintT = setTimeout(_ldocFlHintHide, 6000);\r\n", "")],
  ["objects-canva-harness.js", "the card comes over an object already picked",
    s => s.replace("    if (!h || h.locked || !currentOrderData || _ldocFlSel) return;\r\n    var fs = _ldocFloatsOf(_ldocTpl()), list = (ids", "    if (!h || h.locked || !currentOrderData) return;\r\n    var fs = _ldocFloatsOf(_ldocTpl()), list = (ids")],
  ["objects-canva-harness.js", "the card is not made safe",
    s => s.replace("data-flhint=\"' + _ldocEsc(f.id) + '\"", "data-flhint=\"' + f.id + '\"")],
  ["objects-canva-harness.js", "a key typed leaves the card up",
    s => s.replace("    if (_ldocFlHintEl && !/^(Alt|Control|Meta|Shift)$/.test(e.key)) _ldocFlHintHide();\r\n", "")],
  ["objects-canva-harness.js", "closing the book leaves the card up",
    s => s.replace("    _ldocPopClose();\r\n    _ldocFlHintHide();\r\n    _ldocFlStop();\r\n", "    _ldocPopClose();\r\n    _ldocFlStop();\r\n")],
  ["objects-canva-harness.js", "the builder's Elements lists only what can be added",
    s => s.replace("_lbdOpenMenu(anchor, 'Elements', _ldocFlMenuItems(where))", "_lbdOpenMenu(anchor, 'Elements', _LDOC_FL_ADD.map(function(x) { return { label: x[1], icon: x[2], run: function() { _ldocFlAdd(x[0], where); } }; }))")],
  ["objects-canva-harness.js", "the book's Elements lists only what can be added",
    s => s.replace("_lbdOpenMenu(b, 'Elements', _ldocFlMenuItems(where))", "_lbdOpenMenu(b, 'Elements', _LDOC_FL_ADD.map(function(x) { return { label: x[1], icon: x[2], run: function() { _ldocFlAdd(x[0], where); } }; }))")],
  ["objects-canva-harness.js", "the book's words typed in cover what is behind them",
    s => s.replace(".ldoc--edit .ldoc-slide:focus { background: rgba(20, 83, 45, 0.04);", ".ldoc--edit .ldoc-slide:focus { background: #fbfdfb;")],
  ["objects-canva-harness.js", "the book's words pointed at cover what is behind them",
    s => s.replace(".ldoc--edit .ldoc-slide:hover { background: rgba(184, 142, 47, 0.06); }", ".ldoc--edit .ldoc-slide:hover { background: rgba(250, 247, 238, 0.7); }")],
  ["objects-canva-harness.js", "the builder's words pointed at cover what is behind them",
    s => s.replace(".lbw-page.has-fl .lbw-text:hover { background: rgba(184, 142, 47, 0.06); }\r\n", "")],
  ["practice-recording-harness.js", "the microphone is asked for a call again (the voice filters on)",
    s => s.replace("    var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };", "    var a = {};")],
  ["practice-recording-harness.js", "48 kHz asked as exact, so a phone with one microphone is refused",
    s => s.replace("    if (s.sampleRate) a.sampleRate = { ideal: 48000 };", "    if (s.sampleRate) a.sampleRate = { exact: 48000 };")],
  ["practice-recording-harness.js", "the bitrate left to the browser",
    s => s.replace("  BITRATE: 160000,", "  BITRATE: 0,")],
  ["practice-recording-harness.js", "the take recorded in quarter-second slivers again",
    s => s.replace("  TIMESLICE: 1000,", "  TIMESLICE: 250,")],
  ["practice-recording-harness.js", "an Apple browser asked for WebM first",
    s => s.replace("      ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']", "      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4']")],
  ["practice-recording-harness.js", "a microphone refused is asked for again",
    s => s.replace("    return n === 'NotAllowedError' || n === 'SecurityError'", "    return n === 'SecurityError'")],
  ["practice-recording-harness.js", "settings refused: straight to a plain ask with the filters on",
    s => s.replace("      return ask(plain).catch(function(err2) {", "      return ask(true).catch(function(err2) {")],
  ["practice-recording-harness.js", "a track that kept its noise filter on is not asked again",
    s => s.replace("      // track is asked once more, and what it gives is what is recorded.\r\n      var t = (stream && stream.getAudioTracks) ? stream.getAudioTracks()[0] : null;\r\n      var st = A.settingsOf(stream);\r\n      if (!t || !t.applyConstraints || !A.FILTERS.some(function(k) { return st[k] === true; })) return stream;\r\n      return Promise.resolve(t.applyConstraints(want)).then(function() { return stream; }, function() { return stream; });", "      // track is asked once more, and what it gives is what is recorded.\r\n      return stream;")],
  ["practice-video-playlist-harness.js", "the camera's microphone that kept its noise filter on is not asked again",
    s => s.replace("    }).then(function(stream) {\r\n      var t = (stream && stream.getAudioTracks) ? stream.getAudioTracks()[0] : null;\r\n      var st = A.settingsOf(stream);\r\n      if (!t || !t.applyConstraints || !A.FILTERS.some(function(k) { return st[k] === true; })) return stream;\r\n      return Promise.resolve(t.applyConstraints(want)).then(function() { return stream; }, function() { return stream; });", "    }).then(function(stream) {\r\n      return stream;")],
  ["practice-recording-harness.js", "a wake lock arriving after the take ended is kept, the screen held on",
    s => s.replace("      if (!A._wakeWant) { try { w.release(); } catch (e) {} return; }", "")],
  ["practice-recording-harness.js", "the take is saved without its length",
    s => s.replace("      var fixed = ms > 0 ? A.fixWebmDuration(u8, ms) : null;", "      var fixed = null;")],
  ["practice-recording-harness.js", "the take is saved with the clock's seconds, not the file's",
    s => s.replace("      return { blob: fixed ? new Blob([fixed], { type: type }) : blob, secs: ms > 0 ? Math.round(ms / 10) / 100 : secs };", "      return { blob: fixed ? new Blob([fixed], { type: type }) : blob, secs: secs };")],
  ["practice-recording-harness.js", "a file with a SeekHead is written into, its positions moved",
    s => s.replace("      if (e.id === 0x114D9B74 || e.id === 0x1F43B675) return null;", "      if (e.id === 0x1F43B675) return null;")],
  ["practice-recording-harness.js", "the length stops at the last block's start",
    s => s.replace("    return ms(last) + (ms(step) > 0 && ms(step) < 200 ? ms(step) : 0);", "    return ms(last);")],
  ["practice-recording-harness.js", "a cluster of unknown size is read as running to the end of the file",
    s => s.replace("if (e.end < 0 && A._TOP.indexOf(k.id) > -1) break;", "if (false) break;")],
  ["practice-recording-harness.js", "a size that needs a second byte is squeezed into one",
    s => s.replace("    while (need < 8 && v > Math.pow(2, 7 * need) - 2) need++;", "")],
  ["practice-recording-harness.js", "the line recorder records with the browser's own defaults again",
    s => s.replace("      R._started = Date.now();\r\n      var mr = A.recorder(stream);", "      R._started = Date.now();\r\n      var mr = new MediaRecorder(stream);")],
  ["practice-recording-harness.js", "the line recorder saves the raw chunks, with no length",
    s => s.replace("        A.finish(chunks, mr.mimeType || (chunks[0] && chunks[0].type) || 'audio/webm', secs).then(function(f) {", "        Promise.resolve({ blob: new Blob(chunks, { type: 'audio/webm' }), secs: secs }).then(function(f) {")],
  ["practice-recording-harness.js", "the line recorder lets the screen sleep mid-take",
    s => s.replace("      mr.start(A.TIMESLICE);\r\n      A.keepAwake(true);\r\n      R._setRecBtn(root, lineId, section, true);", "      mr.start(A.TIMESLICE);\r\n      R._setRecBtn(root, lineId, section, true);")],
  ["practice-recording-harness.js", "the Record sheet asks for a call again",
    s => s.replace("    var A = window.lhcRecAudio;\r\n    A.open().then(function(stream) {\r\n      var mr = A.recorder(stream);", "    var A = window.lhcRecAudio;\r\n    navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {\r\n      var mr = A.recorder(stream);")],
  ["practice-recording-harness.js", "the Record sheet records in quarter-second slivers",
    s => s.replace("      mr.start(A.TIMESLICE); _sbRecording = true; _sbRecElapsed = 0;", "      mr.start(250); _sbRecording = true; _sbRecElapsed = 0;")],
  ["practice-recording-harness.js", "the recording bar is not told what the microphone gave",
    s => s.replace("      _sbRecCollapse(q);\r\n    }).catch(function(err) { sbShowRecStatus('Microphone not available: '", "      _sbRecCollapse();\r\n    }).catch(function(err) { sbShowRecStatus('Microphone not available: '")],
  ["practice-recording-harness.js", "the page does not read the take from its link",
    s => s.replace("      window.__DEEPLINK_SBTAKE   = p.get('sbTake')       || '';", "")],
  ["practice-recording-harness.js", "the ?sb= handler forgets the take",
    s => s.replace("      if (_deepSbTake) window.__sbmTakePending = _deepSbTake;", "")],
  ["practice-recording-harness.js", "the shared link does not name the take",
    s => s.replace("    return _sbLinkWith(url, 'sbTake', rec.id);", "    return url;")],
  ["practice-recording-harness.js", "a take opened from its link is put in the player to be read later",
    s => s.replace("      _sbmLoad(rec, song, true);\r\n      _sbmPaintPractice(song);", "      _sbmLoad(rec, song, false);\r\n      _sbmPaintPractice(song);")],
  ["practice-recording-harness.js", "a take opened from its link: its song not opened among the songbook's",
    s => s.replace("      _sbmPlState().open[base] = true;", "")],
  ["practice-recording-harness.js", "the row's name plays the take instead of renaming it",
    s => s.replace("onclick=\"WO.sbmRecRenameStart(\\'' + q + '\\', this)\"", "onclick=\"WO.sbmPlay(\\'' + q + '\\')\"")],
  ["practice-recording-harness.js", "the row's Stop does nothing",
    s => s.replace("'<button class=\"sbm-rec__act sbm-rec__stop\" onclick=\"WO.sbmStop(\\'' + q + '\\')\"", "'<button class=\"sbm-rec__act sbm-rec__stop\" onclick=\"\"")],
  ["practice-recording-harness.js", "the take's menu has no WhatsApp",
    s => s.replace("(r.__waiting ? '' : '<button class=\"sbm-btn\" onclick=\"WO.sbmCloseSheet();WO.sbmRecShare(\\'' + q + '\\')\">", "(r.__waiting ? '' : '<button class=\"sbm-btn\" onclick=\"WO.sbmCloseSheet()\">")],
  ["practice-recording-harness.js", "Practice Tracks redraws under a name being typed",
    s => s.replace("    if (_sbmRenaming) { _sbmPracLater = true; return; }", "")],
  ["practice-recording-harness.js", "a line's list redraws under a name being typed",
    s => s.replace("    if (R._renaming) { R._paintLater = true; return; }", "")],
  ["practice-recording-harness.js", "Escape in a name being typed closes Practice Tracks",
    s => s.replace("    if (ev.target && ev.target.classList && ev.target.classList.contains('lhc-rename')) return;", "")],
  ["practice-recording-harness.js", "a rename keeps an empty name",
    s => s.replace("    var changed = !!(keep && name && name !== was);", "    var changed = !!keep;")],
  ["practice-recording-harness.js", "Enter and the blur after it save twice",
    s => s.replace("    if (over) return;\r\n    over = true;", "    over = true;")],
  ["practice-recording-harness.js", "a tap in the name field plays the take",
    s => s.replace("  ['click', 'dblclick', 'pointerup'].forEach(function(t) { inp.addEventListener(t, function(e) { e.stopPropagation(); }); });", "")],
  ["practice-recording-harness.js", "a refused rename leaves the new name showing",
    s => s.replace("      console.error(err);\r\n      show(was);", "      console.error(err);")],
  ["practice-recording-harness.js", "a line's take is renamed in one copy only",
    s => s.replace("    all.forEach(function(x) { x.name = name; });", "    all[0].name = name;")],
  ["practice-recording-harness.js", "the menu's Rename goes back to prompt()",
    s => s.replace("    setTimeout(function() { sbmRecRenameStart(id); }, 0);", "    var n = prompt('Name this take'); if (n) _sbmRecRenameSave(_sbmRecById(id), n);")],
  ["practice-recording-harness.js", "a take put in the player behind the page is read whole",
    s => s.replace("    var p = _sbmAudioFor(rec, song, eager ? 'auto' : 'metadata', _sbmIsVideo(rec) ? null : _sbmPlEl()); if (!p) return;", "    var p = _sbmAudioFor(rec, song, 'auto', _sbmIsVideo(rec) ? null : _sbmPlEl()); if (!p) return;")],
  ["practice-recording-harness.js", "a take still loading does not say so",
    s => s.replace("    audio.addEventListener('waiting', function() { var p = cur(); if (p) { p.waiting = true; _sbmPaintPlayer(); } });", "")],
  ["practice-recording-harness.js", "a play cut short by a pause is told as a failure",
    s => s.replace("      if (_sbmPlayer !== p || (err && err.name === 'AbortError') || p.audio.__lhcWhole) return;", "      if (_sbmPlayer !== p || p.audio.__lhcWhole) return;")],
  ["practice-recording-harness.js", "play() refused without an event leaves the button on Pause",
    s => s.replace("      p.waiting = false;\r\n      showToast('That recording would not play', 'error');", "      p.waiting = false;")],
  ["section-part-order-harness.js", "the Builder reads a section with songs first, whatever order it keeps",
    s => s.replace("return { songs: songs, ordered: ordered, seq: _woMixRuns(_woMixOrder(sRefs, ordered, _woSecMix(sec.id)), md) };", "return { songs: songs, ordered: ordered, seq: _woMixRuns(_woMixOrder(sRefs, ordered, null), md) };")],
  ["section-part-order-harness.js", "a part whose id a save numbered again loses its place",
    s => s.replace("      slots.forEach(function(sl) { if (sl.c === c && !sl.r && loose.length) sl.r = loose.shift(); });", "")],
  ["section-part-order-harness.js", "a list put in another order elsewhere is not followed",
    s => s.replace("      if (mine.some(function(sl, j) { return sl.r !== p[1][j]; })) mine.forEach(function(sl, j) { sl.r = p[1][j]; });", "")],
  ["section-part-order-harness.js", "a part added goes last whatever the cursor is on",
    s => s.replace("    var anchor = (!_lbdMixEnd && _lbdCurSec === secId) ? _lbdCurEl : '', w = -1;", "    var anchor = '', w = -1;")],
  ["section-part-order-harness.js", "a section dragged back to songs first keeps an order of its own",
    s => s.replace("      if (_woMixPlain(seq)) delete lay[i].parts;\r\n      else lay[i].parts = toks;", "      lay[i].parts = toks;")],
  ["section-part-order-harness.js", "a medley's song dragged away leaves its medley behind",
    s => s.replace("      if (b - a + 1 !== mem.length) {", "      if (false) {")],
  ["section-part-order-harness.js", "the other parts' sortOrder is not kept with their places",
    s => s.replace("        iNew.forEach(function(x, k) { if (sorts[k] !== undefined) x.sortOrder = sorts[k]; });", "")],
  ["section-part-order-harness.js", "the LCD lays out a section that has a placeholder among its parts",
    s => s.replace("    if (last - first + 1 !== mov.length) return false;", "")],
  ["section-part-order-harness.js", "another device's order is taken over a move here not yet saved",
    s => s.replace("      if (!s || j(e) === j(s) || j(e) !== j(was[e.id])) return;", "      if (!s || j(e) === j(s)) return;")],
  ["section-part-order-harness.js", "a text the LCD cannot name is put last",
    s => s.replace("      out.push(r && out.indexOf(r) === -1 ? r : g.c);", "      if (r && out.indexOf(r) === -1) out.push(r);")],
  ["section-part-order-harness.js", "the Library's PDF from stored rows puts songs first",
    s => s.replace("        parts = _woMixOrder(sP, iP, sec.parts).map(function(r) { return r.p; });", "        parts = sP.concat(iP).map(function(r) { return r.p; });")],
  ["section-part-order-harness.js", "the Liturgy Book's contents drop a part's drag within its section",
    s => s.replace("      if (toSec === d.sec) moved = _lbdElMoveMixed(d.sec, d.refs0, refs, d.key);", "      if (toSec === d.sec) moved = false;")],
  // The Songs page as a music library, and adding a song by pasting it (gotcha 156).
  // ---- the Music Library's category cards (2026-12-14) ----------------------
  ["library-category-cards-harness.js", "Good Friday is not Lent, so its songs reach no season card",
    s => s.replace("re: /^(lent|ash wednesday|maundy thursday|good friday)$/, pick: 'Lent'", "re: /^lent$/, pick: 'Lent'")],
  ["library-category-cards-harness.js", "\"All Seasons\" earns a card of its own",
    s => s.replace("    for (var i = 0; i < _SF_SEASONS.length; i++) if (_SF_SEASONS[i].re.test(v)) return _SF_SEASONS[i].fam;\r\n    return '';", "    for (var i = 0; i < _SF_SEASONS.length; i++) if (_SF_SEASONS[i].re.test(v)) return _SF_SEASONS[i].fam;\r\n    return v ? 'other' : '';")],
  ["library-category-cards-harness.js", "a theme card matches a theme anywhere in the song's list, not the whole value",
    s => s.replace("      return _sfSplit(song.theme).some(function(v) { return v.toLowerCase() === t; });", "      return String(song.theme || '').toLowerCase().indexOf(t) >= 0;")],
  ["library-category-cards-harness.js", "a theme typed in another case makes a second card",
    s => s.replace("        var k = t.toLowerCase();", "        var k = t;")],
  ["library-category-cards-harness.js", "the themes come back in the order they were met, not biggest first",
    s => s.replace("      .sort(function(a, b) { return (b.n - a.n) || a.label.localeCompare(b.label); });", "      ;")],
  ["library-category-cards-harness.js", "a contemporary hymn is counted as both",
    s => s.replace("    if (shelf === 'contemporary') return style.indexOf('contemporary') >= 0 && style.indexOf('hymn') < 0;", "    if (shelf === 'contemporary') return style.indexOf('contemporary') >= 0;")],
  ["library-category-cards-harness.js", "the coming service's card no longer shares its season's picture",
    s => s.replace("    return _SF_SEASONS.some(function(x) { return x.fam === k; }) ? 'season:' + k : '';", "    return '';")],
  ["library-category-cards-harness.js", "a season with no songs yet has no card to ask about",
    s => s.replace("|| s.row === 'season'; })", "; })")],
  ["library-category-cards-harness.js", "a season nobody has tagged yet is left out of the row, not dimmed",
    s => s.replace("(s.n ? '' : ' is-sf-empty')", "''")],
  ["library-category-cards-harness.js", "an empty card is drawn anyway, so the row fills with nothing",
    s => s.replace("return s.n > 0 || s.key === '' || s.key === 'favs' || s.row === 'season';", "return true;")],
  ["library-category-cards-harness.js", "the themes row shows everything, however small",
    s => s.replace("    var cut = (keep.length ? keep : cards).slice(0, _SF_THEME_MAX);", "    var cut = cards;")],
  ["library-category-cards-harness.js", "the theme being browsed is cut away, leaving its songs with no card marked",
    s => s.replace("    if (chosen && !cut.some(function(c) { return c.key === chosen; })) {", "    if (false) {")],
  ["library-category-cards-harness.js", "a picture address is trusted whatever is in it",
    s => s.replace("  return (/^https?:\\/\\//.test(u) && !/['\"()\\\\\\s]/.test(u)) ? u : '';", "  return u;")],
  ["library-category-cards-harness.js", "a song's cover is read from a key nothing writes",
    s => s.replace("  var c = song && song.display_style && typeof song.display_style === 'object' ? song.display_style.cover : null;", "  var c = song && song.cover;")],
  ["library-category-cards-harness.js", "the guide's step no longer says which value to tick",
    s => s.replace("'Tick {value} under {field}'", "'Tick it'")],
  ["library-category-cards-harness.js", "the guide button goes back into the grid flow, growing every card",
    s => s.replace("    position:absolute; top:9px; right:10px; z-index:2;\r\n    width:26px; height:26px;", "    width:26px; height:26px;")],
  ["library-category-cards-harness.js", "the count sits under the guide button",
    s => s.replace("  #songFinderView.sf-ml .sf-shelf-n { position:relative; z-index:1; margin-right:30px; pointer-events:none; }", "  #songFinderView.sf-ml .sf-shelf-n { position:relative; z-index:1; pointer-events:none; }")],
  ["library-category-cards-harness.js", "the card is a button again, so it cannot hold the guide button",
    s => s.replace("'<button type=\"button\" class=\"sf-shelf-hit\" aria-pressed=\"' + on + '\"'", "'<span class=\"sf-shelf-hit\" data-pressed=\"' + on + '\"'")],
  ["library-category-cards-harness.js", "a card's key reaches its handler unescaped (gotcha 47)",
    s => s.replace("sfShelf(\\'' + _sfJsq(s.key)", "sfShelf(\\'' + escapeHtml(s.key)")],
  ["library-category-cards-harness.js", "a card's picture saves without being read back",
    s => s.replace("        if (!back || String(back.image_url || '') !== String(url || '')) throw new Error('The database did not keep the picture.');", "")],
  ["library-category-cards-harness.js", "a song's cover blanks every other key of display_style",
    s => s.replace("        Object.keys(cur).forEach(function(k) { next[k] = cur[k]; });", "")],
  ["library-category-cards-harness.js", "taking a cover off leaves the key behind",
    s => s.replace("        else delete next.cover;", "")],
  ["library-category-cards-harness.js", "the replaced picture's file is deleted before the new one is kept",
    s => s.replace("          if (was && was.path && was.path !== pic.path) _sfDropFile(was.path);", "")],
  ["library-category-cards-harness.js", "the cover picture is uploaded at camera size",
    s => s.replace("      var w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h, 720) || 1;", "      var w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h) || 1;")],
  ["library-category-cards-harness.js", "the song cards go back to their old size",
    s => s.replace("grid-template-columns:repeat(auto-fill,minmax(132px,1fr)); gap:14px 12px", "grid-template-columns:repeat(auto-fill,minmax(168px,1fr)); gap:16px 14px")],
  ["library-category-cards-harness.js", "a phone keeps two columns",
    s => s.replace("grid-template-columns:repeat(auto-fill,minmax(100px,1fr)); gap:11px 9px", "grid-template-columns:repeat(auto-fill,minmax(146px,1fr)); gap:11px 9px")],
  ["library-category-cards-harness.js", "Victory cannot be ticked on an edited song",
    s => s.replace("<div class=\"theme-option\"><label><input type=\"checkbox\" value=\"Victory\" onchange=\"updateThemeSelection('edit')\"> Victory</label></div>\r\n                    ", "")],
  ["song-finder-library-harness.js", "a cue such as \"Chorus x2\" is put on the screen",
    s => s.replace("    if (rep && (rep[1] || rep[4]) && lhcSectionTag(rep[2] + (rep[3] ? ' ' + rep[3] : ''))) {", "    if (false) {")],
  ["song-finder-library-harness.js", "copyright lines go up on the wall",
    s => s.replace("    if (_LHC_PASTE_COPY.test(t)) { out.dropped.copyright++; return; }", "")],
  ["song-finder-library-harness.js", "a tab is one space, moving every chord off its letter",
    s => s.replace("      if (l.charAt(i) === '\\t') { do { o += ' '; } while (o.length % 4); } else o += l.charAt(i);", "      o += l.charAt(i) === '\\t' ? ' ' : l.charAt(i);")],
  ["song-finder-library-harness.js", "a NBSP is left in the chord row",
    s => s.replace("    .replace(/[  -   　]/g, ' ')", "")],
  ["song-finder-library-harness.js", "the title already typed is left at the top of the words",
    s => s.replace("    } else if (opts.title && _lhcPasteSame(h, opts.title)) {", "    } else if (false) {")],
  ["song-finder-library-harness.js", "a first lyric is taken for a title over a title already typed",
    s => s.replace("    } else if (!opts.title && !out.title && h.length <= 60 && !/[,;]$/.test(h) &&", "    } else if (!out.title && h.length <= 60 && !/[,;]$/.test(h) &&")],
  ["song-finder-library-harness.js", "a short song's first line is taken for its title",
    s => s.replace("      if (rest >= 4) { meta('title', h); body[first] = null; out.titleFrom = 'line'; }", "      if (rest >= 1) { meta('title', h); body[first] = null; out.titleFrom = 'line'; }")],
  ["song-finder-library-harness.js", "two inline chords run into each other",
    s => s.replace("    if (chords.length && col <= chords.length) col = chords.length + 1;", "")],
  ["song-finder-library-harness.js", "the page's shared indentation is kept",
    s => s.replace("  if (indent > 0 && indent < Infinity) tidy = tidy.map(function(l) { return l ? l.slice(indent) : l; });", "")],
  ["song-finder-library-harness.js", "Ash Wednesday is not the coming service",
    s => s.replace("  if (d <= ashd && ashd < s) return R('lent', 'Lent', 'Ash Wednesday', ashd, ['Lent'], LENT);", "")],
  ["song-finder-library-harness.js", "Christmas Eve is not the coming service",
    s => s.replace("  if (d <= eve && eve < s && d.getMonth() === 11) return R('christmas', 'Christmas', 'Christmas Eve', eve, ['Christmas'], /^christmas$/i);", "")],
  ["song-finder-library-harness.js", "every song of a kind is drawn alike",
    s => s.replace("  var h = _lhcArtHash((song && (song.id || song.title)) || '');", "  var h = 7;")],
  ["song-finder-library-harness.js", "a contemporary hymn is on both shelves",
    s => s.replace("    if (shelf === 'contemporary') return style.indexOf('contemporary') >= 0 && style.indexOf('hymn') < 0;", "    if (shelf === 'contemporary') return style.indexOf('contemporary') >= 0;")],
  ["song-finder-library-harness.js", "a season card misses its own Sundays",
    s => s.replace("re: /^advent\\b/, pick: 'Advent 1st Sunday'", "re: /^advent$/, pick: 'Advent 1st Sunday'")],
  ["song-finder-library-harness.js", "an empty Favourites card is not drawn, so nothing says how to fill it",
    s => s.replace("s.n > 0 || s.key === '' || s.key === 'favs' || s.row === 'season'", "s.n > 0 || s.key === '' || s.row === 'season'")],
  ["song-finder-library-harness.js", "By Key loses the list's order within a key",
    s => s.replace("      .sort(function(a, b) { return (_sfKeyRank(a.g) - _sfKeyRank(b.g)) || (a.i - b.i); })", "      .sort(function(a, b) { return (_sfKeyRank(a.g) - _sfKeyRank(b.g)) || (b.i - a.i); })")],
  ["song-finder-library-harness.js", "a songbook is listed as a coming service",
    s => s.replace("    return (orders || []).filter(function(o) { return o && o.id && String(o.id).indexOf('standalone_') !== 0; })", "    return (orders || []).filter(function(o) { return o && o.id; })")],
  ["song-finder-library-harness.js", "a paste writes over a field already typed",
    s => s.replace("  if (!el || !value || String(el.value || '').trim()) return;", "  if (!el || !value) return;")],
  ["song-finder-library-harness.js", "\"as copied\" leaves the fields the paste filled",
    s => s.replace("  p.filled.forEach(function(f) {", "  [].forEach(function(f) {")],
  ["song-finder-library-harness.js", "Paste never shows the guide",
    s => s.replace("  if (!_sgSeen()) { lhcSongGuideOpen(go); return; }", "")],
  ["song-finder-library-harness.js", "the full editor's words never reach the paste box",
    s => s.replace("if (currentLyricsMode === 'new' && typeof _asmPasteSync === 'function') _asmPasteSync(lyrics);", "")],
  ["song-finder-library-harness.js", "the open song is drawn in the dark page's light ink",
    s => s.replace("  #songFinderView.sf-ml #sfWorkspacePanel,\r\n", "  #songFinderView.sf-ml #sfNothing,\r\n")],
  // The guide as a real case: Google, Ultimate Guitar, a phone's copy and paste (gotcha 158).
  ["song-finder-library-harness.js", "the guide's song carries a line of the chorus under copyright",
    s => s.replace("['L', \"Than when we'd first begun.\"]", "['L', 'A line with the word ransomed in it']")],
  ["song-finder-library-harness.js", "the guide taps the first result without weighing the others",
    s => s.replace("[4600,  1, 'sc-res', 'r3', { cap: 1, hover: 'r3' }],", "[4600,  1, 'sc-res', 'r1', { cap: 1, hover: 'r1' }],")],
  ["song-finder-library-harness.js", "the guide's selection starts at the top of the page, not at the first section heading",
    s => s.replace("_sgLine(d, 'sg-ul', d[0] === 'T' && d[1] === '[Refrain]' ? ' data-sg=\"refrain\"' : '')", "_sgLine(d, 'sg-ul', '')")],
  ["song-finder-library-harness.js", "the guide's drag stops a line short of the end",
    s => s.replace("  if (!ms) { tick(lines.length - 1); return; }", "  if (!ms) { tick(lines.length - 2); return; }")],
  ["song-finder-library-harness.js", "Copy is never tapped",
    s => s.replace("[17900, 2, 'sc-ug is-menu is-tap', 'keep'],", "[17900, 2, 'sc-ug is-menu', 'keep'],")],
  ["song-finder-library-harness.js", "Paste is never tapped",
    s => s.replace("[22400, 3, 'sc-ug is-app is-pmenu is-tap', 'keep', { focus: 'box' }],", "[22400, 3, 'sc-ug is-app is-pmenu', 'keep', { focus: 'box' }],")],
  ["song-finder-library-harness.js", "the guide no longer says any chord site works",
    s => s.replace("  'Pick a chord site. Any of them works; Ultimate Guitar is the easiest to copy from.',", "  'Pick Ultimate Guitar.',")],
  ["song-finder-library-harness.js", "Replay starts where the last one ended",
    s => s.replace("  _sgStop();\r\n  _sgReset();\r\n", "  _sgStop();\r\n")],
  ["song-finder-library-harness.js", "reduced motion plays only the first frame of the guide",
    s => s.replace("  if (still) { _SG_FRAMES.forEach(function(f) { _sgShow(f, true); }); return; }", "  if (still) { _sgShow(_SG_FRAMES[0], true); return; }")],
  ["song-finder-library-harness.js", "the guide searches for something else",
    s => s.replace("var _SG_QUERY = 'amazing grace chords';", "var _SG_QUERY = 'worship chords';")],
  ["song-finder-library-harness.js", "a phone lays the guide out its own way again",
    s => s.replace("    .sg-stage { border-radius:10px; }\r\n", "    .sg-stage { border-radius:10px; }\r\n    .sg-ug-side, .sg-ug-chords { display:none; }\r\n")],
  ["song-finder-library-harness.js", "the guide's scene is sized by the screen",
    s => s.replace("width:880px; height:495px; font-size:12.76px;", "width:100%; height:100%; font-size:1.45cqw;")],
  ["song-finder-library-harness.js", "the scene is never scaled to the stage",
    s => s.replace("  sc.style.transform = 'scale(' + (st.clientWidth / sc.offsetWidth) + ')';", "  sc.style.transform = 'none';")],
  ["song-finder-library-harness.js", "the finger is placed in the scaled screen's pixels",
    s => s.replace("  _sgCursorAt(((x - s.left) / s.width * 100) + '%', ((y - s.top) / s.height * 100) + '%');", "  _sgCursorAt((x - s.left) + 'px', (y - s.top) + 'px');")],
  ["song-finder-library-harness.js", "the guide does not fit itself when it opens",
    s => s.replace("  _sgFit();\r\n  _sgPlay();\r\n", "  _sgPlay();\r\n")],
  ["take-name-harness.js", "every name ending in 'take N' counts as the app's again",
    s => s.replace("    return _sbmAppTakeWord(k) || !!_sbmAppTakeLabels(rec, song)[k];", "    return true;")],
  ["take-name-harness.js", "an instrument's name counts on every slot, so a person's 'Guitar take 1' is hidden",
    s => s.replace("    try { add(_SB_REC_CATS[tok]); add(_sbRecCatLabel(tok, base)); } catch (e) {}", "    try { add(_SB_REC_CATS[tok]); _sbRecCatsFor(base).forEach(function(o) { add(o[1]); }); } catch (e) {}")],
  ["take-name-harness.js", "the song's parts left out of the app's labels",
    s => s.replace("    try { if (V && _sbSongHasChoir(song)) V.lanes(_sbVoiceRowsFor(song)).forEach(function(q) { add(V.partLabel(q)); add(V.partKey(q)); }); } catch (e) {}", "")],
  ["take-name-harness.js", "the take's own part left out of the app's labels",
    s => s.replace("    try { add(_sbmTakePartLabel(rec, song)); } catch (e) {}", "")],
  ["take-name-harness.js", "'All' dropped from the words every slot has",
    s => s.replace("general(?: recording)?|all|everyone|both|line|take", "general(?: recording)?|everyone|both|line|take")],
  ["take-name-harness.js", "a label compared with its case, so 'Women take 1' reads as a person's",
    s => s.replace("  function _sbmTakeLabelKey(s) { return String(s || '').replace(/[-_]+/g, ' ').replace(/\\s+/g, ' ').trim().toLowerCase(); }", "  function _sbmTakeLabelKey(s) { return String(s || '').replace(/[-_]+/g, ' ').replace(/\\s+/g, ' ').trim(); }")],
  ["take-name-harness.js", "the title asks the old way, without the take or the song",
    s => s.replace("    return _sbmAutoTakeName(rec.name, rec, song) ? 'Take ' + _sbmTakeNumber(rec, recs)", "    return _sbmAutoTakeName(rec.name) ? 'Take ' + _sbmTakeNumber(rec, recs)")],
  ["take-name-harness.js", "a move renumbers a person's name again",
    s => s.replace("        name = _sbmAutoTakeName(rec.name, rec, h.song) ? label + ' take ' + n : rec.name;", "        name = _sbmAutoTakeName(rec.name) ? label + ' take ' + n : rec.name;")],
  ["take-name-harness.js", "a section's chips ignore the name a person gave",
    s => s.replace("escapeHtml(_sbmAutoTakeName(r.name, r, song) ? who + ' take ' + _sbmTakeNumber(r, recs) : String(r.name).replace(/\\s+/g, ' ').trim())", "escapeHtml(who + ' take ' + _sbmTakeNumber(r, recs))")],
  // Drawings in both words views (2026-12-15, gotcha 160): a chord the
  // Lyrics view (or Choir with the chords off) hides stands in at its letter.
  ["songbook-marks-views-harness.js", "a chord in the choir that measures nothing is dropped again",
    s => s.replace("if (cs[ck]) return rel(cs[ck].rect, cs[ck].el, 'token') || _sbmChordStandIn(card, base, sub, key);", "if (cs[ck]) return rel(cs[ck].rect, cs[ck].el, 'token');")],
  ["songbook-marks-views-harness.js", "a hidden chord line's chords are dropped again: Lyrics loses every drawing on a chord",
    s => s.replace("(rel(ws[wk].rect, ws[wk].el, 'token') || (wm[1] == null ? _sbmChordStandIn(card, base, sub, key) : null))", "rel(ws[wk].rect, ws[wk].el, 'token')")],
  ["songbook-marks-views-harness.js", "a hidden chord line's own box is dropped",
    s => s.replace("return rel(base.getBoundingClientRect(), base, 'box') || _sbmChordStandIn(card, base, '', key);", "return rel(base.getBoundingClientRect(), base, 'box');")],
  ["songbook-marks-views-harness.js", "the stand-in is measured in the words' font, so the drawing changes size",
    s => s.replace("font = base.querySelector('.sbv-ch') || ((base.closest && base.closest('.sbv-serif')) ? base : host);", "font = host;")],
  ["songbook-marks-views-harness.js", "Lyrics gives a hidden chord line no spans, so the chord is measured in the wrong font",
    s => s.replace("if (!chordsOn) { _sbvChordSpans(el); return; }", "if (!chordsOn) return;")],
  ["songbook-marks-views-harness.js", "a chord over the spaces before a break stays on the row above",
    s => s.replace("{ at = brk[b]; break; }", "{ break; }")],
  ["songbook-marks-views-harness.js", "a chord past the words' end is drawn at their end",
    s => s.replace("if (r) x = r.right + (col - all.length) * unit;", "if (r) x = r.right;")],
  ["songbook-marks-views-harness.js", "a phone's second chord in a chip stands in over the first",
    s => s.replace("dx = tk.c ? _sbmTextPx(chips[i], String(chips[i].textContent).slice(0, tk.c), 1) * sc : 0;", "dx = 0;")],
  ["songbook-marks-views-harness.js", "a chord over no words stands in on whatever comes next",
    s => s.replace("if (!host || !host.classList.contains('wo-lyrics-lyric-line')) return null;", "if (!host) return null;")],
  ["songbook-marks-views-harness.js", "the stand-in is put at the top of the card, not on its letter's row",
    s => s.replace("return { key: key, x: x + dx - cr.left, y: r.top - cr.top, w: w, h: r.height,", "return { key: key, x: x + dx - cr.left, y: 0, w: w, h: r.height,")],
  ["songbook-marks-views-harness.js", "a letter not shown still answers a box, so a filtered part's strokes stay",
    s => s.replace("return (b && b.height > 0) ? { left: b.left, right: b.left + b.width, top: b.top, height: b.height } : null;", "return b ? { left: b.left, right: b.left + b.width, top: b.top, height: b.height } : null;")],
  ["songbook-marks-views-harness.js", "the stand-in forgets Book Mode's zoom",
    s => s.replace("var w = _sbmTextPx(font, text, 1) * sc; if (!(w > 0)) w = text.length * unit;", "var w = _sbmTextPx(font, text, 1); if (!(w > 0)) w = text.length * unit;")],
  ["songbook-marks-views-harness.js", "the stand-in's em is the words', so a stroke kept in ems changes size",
    s => s.replace("var em = (parseFloat(getComputedStyle(font).fontSize) || 16) * sc, cr = card.getBoundingClientRect();", "var em = (parseFloat(getComputedStyle(host).fontSize) || 16) * sc, cr = card.getBoundingClientRect();")],
  ["songbook-marks-views-harness.js", "a desk's chord row stands in over itself, not the line under it",
    s => s.replace("        do { line = line ? line.nextElementSibling : null; } while (line && !line.classList.contains('vl-ln'));\r\n", "")],
  ["apple-playback-harness.js", "an MP4 take uploaded fragmented, as Safari wrote it",
    s => s.replace("    if ((low.indexOf('webm') === -1 && !mp4) || !blob.size) return Promise.resolve({ blob: blob, secs: secs });", "    if (low.indexOf('webm') === -1 || !blob.size) return Promise.resolve({ blob: blob, secs: secs });")],
  ["apple-playback-harness.js", "the chunk table points 8 bytes short of the audio",
    s => s.replace("    var at = ftyp.length + moovOf(zeros).length + 8;", "    var at = ftyp.length + moovOf(zeros).length;")],
  ["apple-playback-harness.js", "the encoder's priming dropped",
    s => s.replace("      skip = ver(elst) ? u32r(b, e0 + 12) : u32r(b, e0 + 4);", "      skip = 0;")],
  ["apple-playback-harness.js", "the movie's length left 0",
    s => s.replace("u32(mts), u32(movieDur), u32(0x00010000)", "u32(mts), u32(0), u32(0x00010000)")],
  ["apple-playback-harness.js", "the track's length left 0",
    s => s.replace("u32(trackId), u32(0), u32(movieDur)", "u32(trackId), u32(0), u32(0)")],
  ["apple-playback-harness.js", "the media's length left 0",
    s => s.replace("u32(ts), u32(total), lang", "u32(ts), u32(0), lang")],
  ["apple-playback-harness.js", "a take cut short read past its end",
    s => s.replace("            if (pos < 0 || pos + sz > b.length) { pos = b.length + 1; break; }", "")],
  ["apple-playback-harness.js", "a fragment's own base ignored",
    s => s.replace("        if (fl & 0x01) { base = u32r(b, q) * 4294967296 + u32r(b, q + 4); q += 8; }", "        if (fl & 0x01) { q += 8; }")],
  ["apple-playback-harness.js", "lengths given sample by sample ignored",
    s => s.replace("            var du = fDur, sz = fSize;\r\n            if (rf & 0x100) { du = u32r(b, p); p += 4; }", "            var du = fDur, sz = fSize;\r\n            if (rf & 0x100) { p += 4; }")],
  ["practice-video-playlist-harness.js", "a video's lengths given sample by sample ignored",
    s => s.replace("            var du = fDur, sz = fSize, sf = fFlags, ct = 0;\r\n            if (rf & 0x100) { du = u32r(b, p); p += 4; }", "            var du = fDur, sz = fSize, sf = fFlags, ct = 0;\r\n            if (rf & 0x100) { p += 4; }")],
  ["apple-playback-harness.js", "every browser reads an MP4 whole, not only an Apple device",
    s => s.replace("    return window.lhcRecAudio._apple() && /\\.(m4a|mp4|m4b)$/i.test(String(path || '').split('?')[0]);", "    return /\\.(m4a|mp4|m4b)$/i.test(String(path || '').split('?')[0]);")],
  ["apple-playback-harness.js", "play() not asked again once the take is whole",
    s => s.replace("      if (o.play && o.play()) {", "      if (false) {")],
  ["apple-playback-harness.js", "a take stopped meanwhile still given its source",
    s => s.replace("      if (o.live && !o.live()) return;                          // stopped, or another take, meanwhile", "")],
  ["apple-playback-harness.js", "a take read whole again every time it is played",
    s => s.replace("    if (hit && (hit.url || hit.plain)) { audio.src = hit.url || url; return false; }", "")],
  ["apple-playback-harness.js", "old copies never let go",
    s => s.replace("      while (A._localOrder.length > 4) {", "      while (A._localOrder.length > 400) {")],
  ["apple-playback-harness.js", "a take pressed after it was put in the player is never given a source",
    s => s.replace("    if (p.later) _sbmSource(p);", "")],
  ["apple-playback-harness.js", "Practice Tracks gives an Apple device the remote MP4",
    s => s.replace("    else _sbmSource(p);", "    else p.audio.src = url;")],
  ["apple-playback-harness.js", "a play() refused while a take is made whole is called a failure",
    s => s.replace("      if (_sbmPlayer !== p || (err && err.name === 'AbortError') || p.audio.__lhcWhole) return;", "      if (_sbmPlayer !== p || (err && err.name === 'AbortError')) return;")],
  ["apple-playback-harness.js", "a line's take given the remote address",
    s => s.replace("    R._audio = new Audio();", "    R._audio = new Audio(url);")],
  ["apple-playback-harness.js", "the cutter decodes Safari's fragmented bytes",
    s => s.replace("if (RA && RA.wantsWhole && RA.wantsWhole(cut.rec.storage_path)) ab = RA.wholeBytes(new Uint8Array(ab)).buffer;", "")],
  ["apple-playback-harness.js", "no spinner while an Apple take is made whole",
    s => s.replace("      var busy = !a.paused && (p.waiting || !!a.__lhcWhole);", "      var busy = !a.paused && p.waiting;")],
  ["sw-media-range-harness.js", "registering the worker never binds the ask for a new one",
    s => s.replace("        _reg = r;\r\n        _askForNewWorker();\r\n", "        _reg = r;\r\n")],
  ["sw-media-range-harness.js", "a new worker is asked for every time the page is shown",
    s => s.replace("      if (now - _askedAt < 10 * 60 * 1000) return;\r\n", "")],
  ["sw-media-range-harness.js", "a new worker is asked for while the page is hidden",
    s => s.replace("      if (document.visibilityState !== 'visible' || !_reg || !_reg.update) return;", "      if (!_reg || !_reg.update) return;")],
  ["sw-media-range-harness.js", "the ask is bound once for every registration",
    s => s.replace("    if (_askBound) return;\r\n", "")],
  ["apple-playback-harness.js", "a late play() refused for want of a tap is reported as a failure",
    s => s.replace("          if (err && err.name === 'NotAllowedError' && o.refused) { o.refused(); return; }\r\n", "")],
  ["apple-playback-harness.js", "Practice Tracks keeps wanting to play after a refusal",
    s => s.replace("      p.want = false; p.waiting = false; _sbmPaintPlayer();", "      p.waiting = false; _sbmPaintPlayer();")],
  ["apple-playback-harness.js", "a line's take refused late stays on STOP",
    s => s.replace("      R._playing = null; R._audio = null; R.paintAll(root);\r\n      showToast('The take is ready: press play again');", "      R._audio = null; R.paintAll(root);\r\n      showToast('The take is ready: press play again');")],
  ["apple-playback-harness.js", "the Record sheet's take refused late stays on STOP",
    s => s.replace("      if (_sbPlayingId === id) _sbRecRest('');\r\n", "")],
  ["apple-playback-harness.js", "the Versions sheet's take refused late stays playing",
    s => s.replace("      rest(); showToast('The take is ready: press play again');", "      showToast('The take is ready: press play again');")],
  ["offline-takes-harness.js", "a take whose save fails is lost again",
    s => s.replace("      if (uploaded) sb.storage.from(LHC_SUPABASE_BUCKET).remove([path]).catch(function() {});\r\n      hold(err.message);", "      if (uploaded) sb.storage.from(LHC_SUPABASE_BUCKET).remove([path]).catch(function() {});\r\n      showToast('Could not save the take: ' + err.message, 'error');")],
  ["offline-takes-harness.js", "a take stopped offline waits on an upload that cannot go",
    s => s.replace("    if (!sb || (W && W.ok() && window.LHC_Net && LHC_Net.offline && LHC_Net.offline())) { hold('no connection'); return; }", "    if (!sb) { hold('no connection'); return; }")],
  ["offline-takes-harness.js", "no database library: the take is thrown away",
    s => s.replace("    if (!blob || !blob.size) { showToast('Nothing was recorded', 'error'); return; }", "    if (!sb || !blob || !blob.size) { showToast('Nothing was recorded', 'error'); return; }")],
  ["offline-takes-harness.js", "the bytes are not kept",
    s => s.replace("        buf: buf, tries: 0, lastError: ''", "        buf: new ArrayBuffer(0), tries: 0, lastError: ''")],
  ["offline-takes-harness.js", "the phone preview keeps and sends",
    s => s.replace("    try { return !window.__SBM_PREVIEW && typeof indexedDB !== 'undefined' && !!indexedDB; }", "    try { return typeof indexedDB !== 'undefined' && !!indexedDB; }")],
  ["offline-takes-harness.js", "the phone preview saves a file",
    s => s.replace("    if (window.__SBM_PREVIEW) {\r\n      showToast('Could not save the take: ' + (why || 'this view only reads'), 'error');\r\n      return Promise.resolve(null);\r\n    }\r\n", "")],
  ["offline-takes-harness.js", "a device that cannot keep it loses it",
    s => s.replace("      var saved = W.saveBlob(blob, job.name, job.ext);", "      var saved = false;")],
  ["offline-takes-harness.js", "a line's waiting take is not listed",
    s => s.replace("    var wait = W ? W.rows(songId, R._bookNow()).filter(function(t) { return t.line_id != null && String(t.line_id) === String(lineId); }) : [];", "    var wait = [];")],
  ["offline-takes-harness.js", "the badge does not mark a waiting take",
    s => s.replace("      badge.classList.toggle('has-waiting', wn > 0);", "")],
  ["offline-takes-harness.js", "a line's list draws a waiting take as an uploaded one",
    s => s.replace("          if (t.__waiting) return R._waitRowHtml(t, on);\r\n", "")],
  ["offline-takes-harness.js", "a waiting take is played from the bucket",
    s => s.replace("    var url = waiting ? W.url(id) : sb.storage.from(LHC_SUPABASE_BUCKET).getPublicUrl(path).data.publicUrl;", "    var url = sb.storage.from(LHC_SUPABASE_BUCKET).getPublicUrl(path).data.publicUrl;")],
  ["offline-takes-harness.js", "Practice Tracks does not list waiting takes",
    s => s.replace("    var wait = W ? W.rows(base, bk).reverse() : [];", "    var wait = [];")],
  ["offline-takes-harness.js", "Practice Tracks draws a waiting take as an uploaded one",
    s => s.replace("    if (r && r.__waiting) return _sbmWaitRowHtml(r, song, all);\r\n", "")],
  ["offline-takes-harness.js", "Practice Tracks' player asks the bucket for a waiting take",
    s => s.replace("    if (waiting) audio.src = url;\r\n    else if (RA && RA.wantsWhole", "    if (false) audio.src = url;\r\n    else if (RA && RA.wantsWhole")],
  ["offline-takes-harness.js", "a take sent late keeps the number it was given offline",
    s => s.replace("        var name = W.nameFor(rec, rows), placed = false;", "        var name = rec.name, placed = false;")],
  ["offline-takes-harness.js", "a send that already landed is sent again",
    s => s.replace("        if (there) return W._done(rec, there);\r\n", "")],
  ["offline-takes-harness.js", "two windows may send one take",
    s => s.replace("        ? navigator.locks.request('lhc-take-' + wid, { ifAvailable: true }, function(lock) { return lock ? run() : { skipped: true }; })", "        ? run()")],
  ["offline-takes-harness.js", "a file already there stops the send",
    s => s.replace("          if (up && up.error && !/exist|duplicate|409/i.test(", "          if (up && up.error && !/zzz/i.test(")],
  ["offline-takes-harness.js", "a refused row leaves its file in the bucket",
    s => s.replace("          if (placed) sb.storage.from(LHC_SUPABASE_BUCKET).remove([rec.path]).catch(function() {});\r\n", "")],
  ["offline-takes-harness.js", "why it did not go is not kept",
    s => s.replace("        rec.lastError = String((err && err.message) || err || 'not sent');", "        rec.lastError = '';")],
  ["offline-takes-harness.js", "it is tried while still offline",
    s => s.replace("    if (window.LHC_Net && LHC_Net.offline && LHC_Net.offline()) return Promise.resolve(0);\r\n    if (W._all) return W._all;", "    if (W._all) return W._all;")],
  ["offline-takes-harness.js", "the connection coming back sends nothing",
    s => s.replace("    window.addEventListener('lhc:net', function(e) { if (e && e.detail && e.detail.reachable) W.sendAll(); });\r\n", "")],
  ["offline-takes-harness.js", "the app never reads what waits",
    s => s.replace("      if (window.lhcTakeWait) lhcTakeWait.init();\r\n", "")],
  ["offline-takes-harness.js", "the Record sheet loses a take whose upload failed",
    s => s.replace("        if (placed) sup.storage.from(LHC_SUPABASE_BUCKET).remove([storagePath]).catch(function() {});\r\n        hold(err.message);", "        if (placed) sup.storage.from(LHC_SUPABASE_BUCKET).remove([storagePath]).catch(function() {});\r\n        sbShowRecStatus('Upload failed: ' + err.message, 'error');")],
  ["offline-takes-harness.js", "a waiting take is deleted without asking",
    s => s.replace("      if (!ok) return false;\r\n      return W.remove(r.id)", "      return W.remove(r.id)")],
  ["offline-takes-harness.js", "the saved file is not named for the take",
    s => s.replace("      a.download = window.lhcTakeWait.fileName(name, ext);", "      a.download = 'take';")],
  ["offline-takes-harness.js", "Practice Tracks deletes a waiting take from the bucket",
    s => s.replace("      if (window.lhcTakeWait) window.lhcTakeWait.askDelete(id);\r\n      return;\r\n    }\r\n", "    }\r\n")],
  ["offline-takes-harness.js", "a line take sent late is not put among the line's takes",
    s => s.replace("        if (!has(R._takes[sid][k])) (R._takes[sid][k] = R._takes[sid][k] || []).push(row);", "")],
  ["offline-takes-harness.js", "Practice Tracks waits for a read to show a sent take",
    s => s.replace("      if (list && !list.some(function(r) { return String(r.id) === String(row.id); })) list.unshift(row);", "      if (false) list.unshift(row);")],
  ["offline-takes-harness.js", "the lists redraw before the sent take's row is handed over",
    s => s.replace("      // Its row handed over before the lists are told, so they redraw with it.\r\n      try { window.dispatchEvent(new CustomEvent('lhc:take-uploaded', { detail: { songId: rec.songId, row: row, wid: rec.id } })); } catch (e) {}\r\n      W._tell(rec.songId);", "      W._tell(rec.songId);\r\n      try { window.dispatchEvent(new CustomEvent('lhc:take-uploaded', { detail: { songId: rec.songId, row: row, wid: rec.id } })); } catch (e) {}")],
  ["builder-front-page-harness.js", "the words go back to the export's 18px",
    s => s.replace("color: var(--lbw-d-ink); font: 15px/22.3px var(--lbw-doc); }\r\n.lbw-page .lbw-text:hover", "color: var(--lbw-d-ink); font: 18px/25.3px var(--lbw-doc); }\r\n.lbw-page .lbw-text:hover")],
  ["builder-front-page-harness.js", "a design's words keep their full size on the page",
    s => s.replace("font-size: calc(var(--ld-words-s) - 3px)", "font-size: var(--ld-words-s)")],
  ["builder-front-page-harness.js", "the space between sections is not made smaller",
    s => s.replace(".lbw-page .lbw-sec { margin: 13px 0 5px; border-radius: 0; }", ".lbw-page .lbw-sec { margin: 16px 0 8px; border-radius: 0; }")],
  ["builder-front-page-harness.js", "a reading in its template slot gets a grip",
    s => s.replace("    var song = p.type === 'song', grip = inSec && !p.slot;", "    var song = p.type === 'song', grip = inSec;")],
  ["builder-front-page-harness.js", "the overview's rows lose their +",
    s => s.replace("            (id ? '<button type=\"button\" class=\"lbw-ov-add\"", "            (false ? '<button type=\"button\" class=\"lbw-ov-add\"")],
  ["builder-front-page-harness.js", "a part the overview left out loses its place",
    s => s.replace("      if (!vis[x]) { out.push(x); return; }", "      if (!vis[x]) return;")],
  ["builder-front-page-harness.js", "a drop in its own section forgets the parts the overview did not show",
    s => s.replace("    if (to === from) return _lbdElMoveMixed(from, _lbdOvpRefs(from, shown0), _lbdOvpRefs(from, shown1), key);", "    if (to === from) return _lbdElMoveMixed(from, shown0, shown1, key);")],
  ["builder-front-page-harness.js", "a song dropped in another section goes by the other parts' rules",
    s => s.replace("    return !!(key.indexOf('song:') === 0 ? _lbdElSongAcross(id, from, to, there) : _lbdElItemAcross(id, to, there));", "    return !!_lbdElItemAcross(id, to, there);")],
  ["builder-front-page-harness.js", "two taps four seconds apart open a part",
    s => s.replace("    if (t && t.k === k && now - t.at < 400 && Math.abs(e.clientX - t.x) < 32 && Math.abs(e.clientY - t.y) < 32) {\r\n      _lbdOvTap = null;", "    if (t && t.k === k && now - t.at < 4000 && Math.abs(e.clientX - t.x) < 32 && Math.abs(e.clientY - t.y) < 32) {\r\n      _lbdOvTap = null;")],
  ["builder-front-page-harness.js", "a double-tap on the page goes back to the Songbook and All Slides",
    s => s.replace("      // Its own window, a song's or a part's (gotcha 178).\r\n      lbdEditPart(k);", "      if (k.indexOf('song:') === 0) soOpenInSongbook(k.slice(5));\r\n      else lbdAllSlides(k.slice(5));")],
  ["builder-front-page-harness.js", "Shift+Enter does not cut the slide",
    s => s.replace("    out.splice(i, 1, s.slice(0, p).replace(/\\s+$/, ''), s.slice(p).replace(/^\\s+/, ''));", "    out.splice(i, 1, s);")],
  ["builder-front-page-harness.js", "joined slides run their lines together",
    s => s.replace("    var out = slides.slice(), sep = a && b ? '\\n' : '';", "    var out = slides.slice(), sep = '';")],
  ["builder-front-page-harness.js", "a reading's new reference is not looked up",
    s => s.replace("    if (st.reading && title && _woRefKey(_woRefTidy(title)) !== _woRefKey(_woReadingRef(it))) {", "    if (false) {")],
  ["builder-front-page-harness.js", "empty slides are kept on save",
    s => s.replace("    var slides = v.s.map(_lbdAsNorm).filter(function(s, i, a) { return s || a.length === 1; });", "    var slides = v.s.map(_lbdAsNorm);")],
  ["builder-front-page-harness.js", "the window closes over changes without asking",
    s => s.replace("    if (!force && _lbfDirty()) {", "    if (false) {")],
  ["builder-front-page-harness.js", "a song's hold is never let go",
    s => s.replace("    if (st.kind === 'song' && st.base) _sbEditRelease(st.base);", "")],
  ["builder-front-page-harness.js", "a song saved over words changed elsewhere",
    s => s.replace("    if (_sbNormWords(_woLibSongWords(sg).stored) !== _sbNormWords(st.w.stored)) {", "    if (false) {")],
  ["builder-front-page-harness.js", "a song saved outside the Builder's Undo",
    s => s.replace("    _lbdChange(function() { _sbSetCopyWords(sg, words); });", "    _sbSetCopyWords(sg, words);")],
  ["builder-front-page-harness.js", "a song saved in the key shown, not its own",
    s => s.replace("    var words = _woLibSongBack({ words: typed, shown: st.w.shown, stored: st.w.stored, steps: st.w.steps });", "    var words = typed;")],
  ["builder-front-page-harness.js", "a song's window is opened without holding the song",
    s => s.replace("    if (!_sbEditClaim(s)) return false;\r\n    var lib = _lbdLibSong(s.songId);", "    var lib = _lbdLibSong(s.songId);")],
  ["builder-front-page-harness.js", "a paste at the cursor takes the place of everything",
    s => s.replace("    var text = P.lyrics || '', all = !v.trim() || (a === 0 && b >= v.length);", "    var text = P.lyrics || '', all = true;")],
  ["builder-front-page-harness.js", "the steps between keys are counted the wrong way",
    s => s.replace("    var d = (b - a + 12) % 12;\r\n    return d > 6 ? d - 12 : d;", "    var d = (a - b + 12) % 12;\r\n    return d > 6 ? d - 12 : d;")],
  ["builder-front-page-harness.js", "Repeat does not sing a section again",
    s => s.replace("    bl.splice(at + 1, 0, { label: bl[at].label, lines: bl[at].lines.slice() });", "")],
  ["builder-front-page-harness.js", "the page redraws under a part held in the overview",
    s => s.replace("    if ((_lbdPD && _lbdPD.on) || (_lbdED && _lbdED.on) || (_lbdOvP && _lbdOvP.on) || _lbdOvD) return;", "    if ((_lbdPD && _lbdPD.on) || (_lbdED && _lbdED.on) || _lbdOvD) return;")],
  ["builder-front-page-harness.js", "a part's grip in the overview picks nothing up",
    s => s.replace("    if (opg) { _lbdOvpDown(e, opg); return; }\r\n", "")],
  ["builder-front-page-harness.js", "the builder's Ctrl+Z reaches under the window",
    s => s.replace("|| _lbdSheetState || _lbdMenu || _lbf);", "|| _lbdSheetState || _lbdMenu);")],
  ["builder-front-page-harness.js", "the + adds after the part the cursor was on",
    s => s.replace("        var oas = btn.getAttribute('data-ov-sec');\r\n        _lbdSetCur(oas, '');", "        var oas = btn.getAttribute('data-ov-sec');\r\n        _lbdSetCur(oas);")],
  ["builder-front-page-harness.js", "a drag that ends on the backdrop closes the window",
    s => s.replace("    if (e.target === el) { if (_lbfBdDown) _lbfClose(false); _lbfBdDown = false; return; }", "    if (e.target === el) { _lbfClose(false); return; }")],
  ["builder-front-page-harness.js", "the overview's parts lose their bin",
    s => s.replace("      (inSec ? '<button type=\"button\" class=\"lbw-ovp-del\" data-act=\"ovp-del\" title=\"Remove from the order\" aria-label=\"Remove ' + _lbdEsc(lab) + '\"><i class=\"fa-regular fa-trash-can\" aria-hidden=\"true\"></i></button>' : '') +\r\n", "")],
  ["builder-front-page-harness.js", "the overview's bin carries its part's key, so the drag counts every part twice",
    s => s.replace("class=\"lbw-ovp-del\" data-act=\"ovp-del\" title=", "class=\"lbw-ovp-del\" data-ov-part=\"' + _lbdEsc(key) + '\" data-act=\"ovp-del\" title=")],
  ["builder-front-page-harness.js", "a part's bin offered on a song waiting in no section",
    s => s.replace("      (inSec ? '<button type=\"button\" class=\"lbw-ovp-del\"", "      (true ? '<button type=\"button\" class=\"lbw-ovp-del\"")],
  ["builder-front-page-harness.js", "a click on a part's bin taken for a tap on the part",
    s => s.replace("    if (ovp && !t.closest('[data-grip]') && !t.closest('[data-act]')) { _lbdOvPartTap(e, ovp); return; }", "    if (ovp && !t.closest('[data-grip]')) { _lbdOvPartTap(e, ovp); return; }")],
  ["builder-front-page-harness.js", "the overview's bin forgets the section, so a song sung twice leaves every section",
    s => s.replace("        if (dp) _lbdRemovePartKey(dp.getAttribute('data-ov-part'), dps ? dps.getAttribute('data-ov-parts') : '');", "        if (dp) _lbdRemovePartKey(dp.getAttribute('data-ov-part'), '');")],
  ["builder-front-page-harness.js", "a song's bin removes it as an item",
    s => s.replace("    if (kind === 'song') { if (!_lbdSong(id)) return false; lbdUnplaceSong(id, secId || ''); return true; }", "    if (kind === 'song') { if (!_lbdSong(id)) return false; lbdRemoveItem(id); return true; }")],
  ["builder-front-page-harness.js", "a bin removes a part the order no longer has",
    s => s.replace("    if (kind === 'item') { if (!_lbdItem(id)) return false; lbdRemoveItem(id); return true; }", "    if (kind === 'item') { lbdRemoveItem(id); return true; }")],
  ["builder-front-page-harness.js", "an id with a colon in it cut at the colon",
    s => s.replace("    var at = key.indexOf(':'), kind = at > 0", "    var at = key.lastIndexOf(':'), kind = at > 0")],
  ["builder-front-page-harness.js", "the Liturgy Book's parts lose their bin",
    s => s.replace("        rightHtml += '<button type=\"button\" class=\"lb2-idx-pdel\" title=\"Remove from the order\" aria-label=\"' + escapeHtml('Remove ' + label) + '\"><i class=\"fa-regular fa-trash-can\"></i></button>';\r\n", "")],
  ["builder-front-page-harness.js", "the book's bin goes to the part's page instead",
    s => s.replace("    var pdel = t.closest && t.closest('.lb2-idx-pdel');\r\n    if (pdel) {", "    var pdel = null;\r\n    if (pdel) {")],
  ["builder-front-page-harness.js", "the book's bin removes while the book is read only",
    s => s.replace("      if (prow && !_lb2Locked) _lbdRemovePartKey(", "      if (prow) _lbdRemovePartKey(")],
  ["builder-front-page-harness.js", "the book's bins shown while it is read only",
    s => s.replace(".lb2-locked .lb2-idx-pdel { display: none; }", ".lb2-locked .lb2-idx-pdel { }")],
  ["builder-front-page-harness.js", "the book's grips hidden at rest again on a touch screen (the faint rule outside hover: hover)",
    s => s.replace("@media (hover: hover) { .lb2-idx-pgrip { opacity: .45; } }", ".lb2-idx-pgrip { opacity: .45; }")],
  ["builder-front-page-harness.js", "a swipe taken wherever the finger goes left, however far down",
    s => s.replace("    if (dx <= -8 && ax > ay * 1.3) return 'swipe';", "    if (dx <= -8) return 'swipe';")],
  ["builder-front-page-harness.js", "a finger that scrolls before the hold is kept, and swipes later",
    s => s.replace("    if (!armed) return ax > 10 || ay > 10 ? 'let' : '';", "    if (!armed) return '';")],
  ["builder-front-page-harness.js", "a finger armed at once, so the page cannot scroll past a title",
    s => s.replace("armed: !touch, mode: '', timer: 0, go: false, z: 1, mark: 72 };", "armed: true, mode: '', timer: 0, go: false, z: 1, mark: 72 };")],
  ["builder-front-page-harness.js", "any swipe removes, short of its mark too",
    s => s.replace("    var go = s.mode === 'swipe' && s.go, o = s.o;", "    var go = s.mode === 'swipe', o = s.o;")],
  ["builder-front-page-harness.js", "a book row swiped by the finger's pixels, not its zoom's",
    s => s.replace("    var w = Math.max(0, -dx), px = Math.round(w / s.z);", "    var w = Math.max(0, -dx), px = Math.round(w);")],
  ["builder-front-page-harness.js", "the red behind a swipe left under the row",
    s => s.replace("    if (s.panel) { s.panel.style.width = px + 'px'; s.panel.style.right = (-px) + 'px'; }", "    if (s.panel) { s.panel.style.width = px + 'px'; s.panel.style.right = '0px'; }")],
  ["builder-front-page-harness.js", "a held title's drag starts where the finger is, not where it pressed",
    s => s.replace("        o.drag({ clientX: s.x0, clientY: s.y0, pointerId: s.id,", "        o.drag({ clientX: e.clientX, clientY: e.clientY, pointerId: s.id,")],
  ["builder-front-page-harness.js", "the click a swipe ends in reaches the title",
    s => s.replace("    if (s.mode || (s.touch && s.armed)) _ovHSEatUntil = Date.now() + 600;\r\n", "")],
  ["builder-front-page-harness.js", "a quick tap on Keep it swallowed as the swipe's click",
    s => s.replace("    if (!(t && t.closest && t.closest('.lbw-ov, .ldoc-ovt'))) return;\r\n", "")],
  ["builder-front-page-harness.js", "the page scrolls under a held title",
    s => s.replace("    if ((_ovHS && _ovHS.armed) || _lbdOvD || (_lbdOvP && _lbdOvP.on) || _lb2Drag || (_lb2PD && _lb2PD.on)) e.preventDefault();", "    if (_lbdOvD || (_lbdOvP && _lbdOvP.on) || _lb2Drag || (_lb2PD && _lb2PD.on)) e.preventDefault();")],
  ["builder-front-page-harness.js", "a reading in its template slot dragged by its title",
    s => s.replace("        drag: ht.querySelector('[data-grip=\"ovp\"]') ? function(start, ev)", "        drag: true ? function(start, ev)")],
  ["builder-front-page-harness.js", "the book's section swiped with its red in the row, not its last cell",
    s => s.replace("      row: tr, zoom: zoom, panelIn: function(r) { return r.lastElementChild || r; },", "      row: tr, zoom: zoom, panelIn: function(r) { return r; },")],
  ["builder-front-page-harness.js", "a title in the overview not held at all",
    s => s.replace("    if (ovt && !t.closest('.lbw-ovp-del')) { _lbdOvHold(e, ovt); return; }\r\n", "")],
  ["builder-front-page-harness.js", "a part's bin taken for its title, held",
    s => s.replace("    if (ovt && !t.closest('.lbw-ovp-del')) { _lbdOvHold(e, ovt); return; }", "    if (ovt) { _lbdOvHold(e, ovt); return; }")],
  ["builder-front-page-harness.js", "the book's titles held while it is read only",
    s => s.replace("    var btl = !_lb2Locked && t.closest && t.closest('.ldoc-ovt", "    var btl = t.closest && t.closest('.ldoc-ovt")],
  ["builder-front-page-harness.js", "the book's contents scroll under a held title",
    s => s.replace("    if (_ovt) _ovt.addEventListener('touchmove', _ovHSTouchMove, { passive: false });\r\n", "")],
  ["builder-front-page-harness.js", "a held title long-pressed into the phone's own menu",
    s => s.replace("  function _ovHSNoMenu(e) { if (_ovHS && _ovHS.touch) e.preventDefault(); }", "  function _ovHSNoMenu(e) { }")],
  ["builder-front-page-harness.js", "an empty section removed without asking",
    s => s.replace("      _lbdAskRemove('Remove “' + title + '”?', 'It is empty. You can undo this.').then(function(ok) { if (ok) doIt(); });", "      doIt();")],
  ["builder-front-page-harness.js", "a part removed though Keep it was pressed",
    s => s.replace("      if (ok && _lbdItem(itemId) === it) _lbdRemoveItemNow(it, label);", "      if (_lbdItem(itemId) === it) _lbdRemoveItemNow(it, label);")],
  ["builder-front-page-harness.js", "the removal's Undo back to six seconds, with no x",
    s => s.replace("    showToast(msg, 'info', { action: 'Undo', duration: 10000, onAction: lbdUndo, close: true });", "    showToast(msg, 'info', { action: 'Undo', duration: 6000, onAction: lbdUndo });")],
  ["builder-front-page-harness.js", "a toast asked for an x drawn without its room",
    s => s.replace("    el.className = 'toast-notification show ' + (type || '') + (closeBtn ? ' has-close' : '');", "    el.className = 'toast-notification show ' + (type || '');")],
  ["builder-front-page-harness.js", "the toast's bar drains in 3.5 seconds whatever its time",
    s => s.replace("                 + '<span class=\"toast-progress-bar\" style=\"animation-duration:' + duration + 'ms\"></span>';", "                 + '<span class=\"toast-progress-bar\"></span>';")],
  ["builder-front-page-harness.js", "the question drawn outside the book's full screen, where nobody sees it",
    s => s.replace("    _lbdFsAdopt(document.getElementById('lhcAsk'));\r\n", "")],
  ["builder-front-page-harness.js", "the banner left inside the book once full screen ends",
    s => s.replace("      if (el.parentNode !== document.body) document.body.appendChild(el);\r\n", "")],
  ["liturgy-builder-harness.js", "a song removed from the order though Keep it was pressed",
    s => s.replace("      if (!ok || _lbdSong(songId) !== s) return;\r\n      _lbdChange(function() {\r\n        songOrderSections = songOrderSections.filter", "      if (_lbdSong(songId) !== s) return;\r\n      _lbdChange(function() {\r\n        songOrderSections = songOrderSections.filter")],
  ["chord-cards-harness.js", "a chord's words cut at the wrong place (the next chord's column ignored)",
    s => s.replace("      var a = k.col, b = i + 1 < toks.length ? toks[i + 1].col : w.length;\r\n      var text = a < w.length", "      var a = k.col, b = w.length;\r\n      var text = a < w.length")],
  ["chord-cards-harness.js", "words before the first chord dropped",
    s => s.replace("    if (lead) out.push({ t: -1, chord: '', spot: '', text: lead });\r\n", "")],
  ["chord-cards-harness.js", "a word cut mid-way no longer runs on",
    s => s.replace("sg.join = i + 1 < out.length && /\\S$/.test(sg.text) && /^\\S/.test(out[i + 1].text);", "sg.join = false;")],
  ["chord-cards-harness.js", "a chord in the card plays but is not a button to tap",
    s => s.replace("        ch = '<button type=\"button\" class=\"cc-sc' + (sg.spot === o.here ? ' is-here' : '') + (has ? ' has-card' : '') + '\" data-cc-act=\"chip\"", "        ch = '<button type=\"button\" class=\"cc-sc' + (sg.spot === o.here ? ' is-here' : '') + (has ? ' has-card' : '') + '\" data-cc-act=\"\"")],
  ["chord-cards-harness.js", "the section's line the card is on not marked",
    s => s.replace("Object.assign({}, o, { cls: i === line.row ? 'is-this' : '' })", "Object.assign({}, o, { cls: '' })")],
  ["chord-cards-harness.js", "the section runs on into the next section",
    s => s.replace("    while (b + 1 < rows.length && rows[b + 1] && rows[b + 1].kind !== 'section') b++;", "    while (b + 1 < rows.length && rows[b + 1]) b++;")],
  ["chord-cards-harness.js", "words with no chords over them left out of the section",
    s => s.replace("      } else if (r.kind === 'lyric') { html += _ccLineHtml(null, r.text, o); gap = false; n++; }", "      } else if (r.kind === 'lyric') { gap = false; }")],
  ["chord-cards-harness.js", "the words under a chord line shown again as a line of their own",
    s => s.replace("        if (words) i++;\r\n        gap = false; n++;", "        gap = false; n++;")],
  ["chord-cards-harness.js", "a second tap on the same chord only plays it again",
    s => s.replace("if (_ccChipAt && _ccChipAt.spot === cs && tnow - _ccChipAt.t < 450) { _ccCustomise(cf.tok); return; }", "if (false) { _ccCustomise(cf.tok); return; }")],
  ["chord-cards-harness.js", "a tap on another chord taken for a double tap",
    s => s.replace("if (_ccChipAt && _ccChipAt.spot === cs && tnow - _ccChipAt.t < 450)", "if (_ccChipAt && tnow - _ccChipAt.t < 450)")],
  ["chord-cards-harness.js", "a double tap opens the editor where the sheet was scrolled",
    s => s.replace("S.view = 'card'; S.spot = tok.spot; S.chord = tok.chord; S.cardId = ''; S.toTop = true;", "S.view = 'card'; S.spot = tok.spot; S.chord = tok.chord; S.cardId = '';")],
  ["chord-cards-harness.js", "a double tap writes the card that was open, not the chord tapped",
    s => s.replace("S.view = 'card'; S.spot = tok.spot; S.chord = tok.chord; S.cardId = ''; S.toTop = true;", "S.view = 'card'; S.toTop = true;")],
  ["chord-cards-harness.js", "the card no larger than the sheet's own 84vh on a desk",
    s => s.replace("@media (min-width: 821px) { .cc-sheet .sbm-sheet { max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); } }", "")],
  ["chord-cards-harness.js", "the plain F starts its bass from C3, not E2",
    s => s.replace("    var bass = 40 + ((bassPc - 4 + 12) % 12);", "    var bass = 48 + bassPc;")],
  ["chord-cards-harness.js", "a minor chord read as major",
    s => s.replace("      third = 3; q = q.slice(m[0].length);\r\n", "      third = 4; q = q.slice(m[0].length);\r\n")],
  ["chord-cards-harness.js", "Cmaj alone made a major seventh",
    s => s.replace("q = q.slice(m[0].length); majPre = true; }\r\n    else if", "q = q.slice(m[0].length); majPre = true; sev = 11; }\r\n    else if")],
  ["chord-cards-harness.js", "a big chord keeps every note (G13 eight notes)",
    s => s.replace("    if (iv.length > 4) iv = iv.filter(", "    if (false) iv = iv.filter(")],
  ["chord-cards-harness.js", "the same chord whatever its bass (F is F/A)",
    s => s.replace("return x.rootPc === y.rootPc && xb === yb && x.iv.join() === y.iv.join();", "return x.rootPc === y.rootPc && x.iv.join() === y.iv.join();")],
  ["chord-cards-harness.js", "a shape moved below the nut is left there",
    s => s.replace("    if (lo < 0) out = out.map(function(f, i) { return on[i] ? f + 12 : -1; });", "    if (false) out = out.map(function(f, i) { return on[i] ? f + 12 : -1; });")],
  ["chord-cards-harness.js", "a card ignores the key it was written in",
    s => s.replace("    var d = (steps || 0) - (card.step || 0), w = which || card.inst;", "    var d = (steps || 0), w = which || card.inst;")],
  ["chord-cards-harness.js", "the same words twice in a section share one spot",
    s => s.replace("      if (wk) { seen[wk] = (seen[wk] || 0) + 1; lk = wk + '#' + seen[wk]; }", "      if (wk) { lk = wk + '#1'; }")],
  ["chord-cards-harness.js", "a bar mark counts as a chord of the line",
    s => s.replace("        if (!isC(m[0])) continue;\r\n", "")],
  ["chord-cards-harness.js", "an \"every F\" card wins over the spot's own",
    s => s.replace("    return exact || all;\r\n", "    return all || exact;\r\n")],
  ["chord-cards-harness.js", "a card put in again is added twice",
    s => s.replace("    if (i > -1) list[i] = one; else list.push(one);", "    list.push(one);")],
  ["chord-cards-harness.js", "a note ends on a click, not silence",
    s => s.replace("(k <= fade ? (k - 1) / fade : 1);", "(k <= fade ? k / fade : 1);")],
  ["chord-cards-harness.js", "the double-tap that edits also opens the card",
    s => s.replace("    if (_ccTapT && now - _ccTapAt < 420) { clearTimeout(_ccTapT); _ccTapT = 0; return; }\r\n", "")],
  ["chord-cards-harness.js", "a hold that drew is taken for a tap on its lift",
    s => s.replace("      if (held) _ccHeldAt = Date.now();\r\n", "")],
  ["chord-cards-harness.js", "a guitar tab never touched is saved anyway",
    s => s.replace("    return !!(D.frets.some(function(x) { return x >= 0; }) && (D.gtOn || D.tab === 'guitar'));", "    return !!D.frets.some(function(x) { return x >= 0; });")],
  ["chord-cards-harness.js", "a card forgets the key it was written in",
    s => s.replace("      step: steps, style: D.style,", "      step: 0, style: D.style,")],
  ["chord-cards-harness.js", "a save the database did not keep is reported saved",
    s => s.replace("      if (!kept(stored)) throw new Error('the database did not keep it');\r\n", "")],
  ["chord-cards-harness.js", "another device's cards raise the change banner",
    s => s.replace("return { marks: differs('marks'), recs: differs('recs'), structural: differs('lines') || differs('songs') || differs('book') };", "return { marks: differs('marks'), recs: differs('recs'), structural: differs('lines') || differs('songs') || differs('book') || differs('chords') };")],
  ["chord-cards-harness.js", "the tap on a chord is not bound",
    s => s.replace("    root.addEventListener('click', function(e) { _ccClick(e); });\r\n", "")],
  ["chord-cards-harness.js", "a chord with a card is not marked on the sheet",
    s => s.replace("#sbmRoot .wo-lyrics-chord-line .cc-mk { text-decoration: underline dotted #b8862f;", "#sbmRoot .wo-lyrics-chord-line .cc-mk { text-decoration: none;")],
  // The builder's WhatsApp link message: one bold line, then the link (gotcha 148).
  ['liturgy-builder-harness.js', 'the link message gets its sign-off line back',
    s => s.replace('var lk = [\'*The Liturgy for \' + _lbdShareHead(o.title, o.date, o.occasion) + \'.*\', \'Click link to open full\'];',
                   'var lk = [\'*The Liturgy for \' + _lbdShareHead(o.title, o.date, o.occasion) + \'.*\', \'Click link to open full\', \'_LHC Worship Prep_\'];')],
  ['liturgy-builder-harness.js', 'the link message repeats a date the name already has',
    s => s.replace('if (date && !_lbdTitleHasDate(t)) parts.push(String(date).trim());',
                   'if (date) parts.push(String(date).trim());')],
  ['liturgy-builder-harness.js', 'the link message repeats a day the name already says',
    s => s.replace('if (occ && t.toLowerCase().indexOf(occ.toLowerCase()) < 0) parts.push(occ);',
                   'if (occ) parts.push(occ);')],
  ['liturgy-builder-harness.js', 'an asterisk in a service\'s name breaks the message\'s bold',
    s => s.replace('var t = String(title || \'\').replace(/\\*/g, \'\').replace(/\\s+/g, \' \')',
                   'var t = String(title || \'\').replace(/\\s+/g, \' \')')],
  ['liturgy-builder-harness.js', 'the sender stops handing the message the day',
    s => s.replace('date: _lbdShortDate(o), occasion: occ, words: !!words,',
                   'date: _lbdShortDate(o), words: !!words,')],
  ['liturgy-builder-harness.js', 'the short date names the wrong month',
    s => s.replace('dt.getDate() + \' \' + _LBD_MON3[dt.getMonth()] + \' \'',
                   'dt.getDate() + \' \' + _LBD_MON3[dt.getMonth() + 1] + \' \'')],
  ['liturgy-builder-harness.js', 'a day number before a month is no longer read as a date',
    s => s.replace('return new RegExp(\'\\\\b\\\\d{1,2}(?:st|nd|rd|th)?\\\\s+\' + mon + \'(?![a-z])\', \'i\').test(t) ||',
                   'return false ||')],
  // A file or a link opens where the words are (gotcha 183).
  ['songbook-link-view-harness.js', 'a row of Attached Resources opens a sheet again',
    s => s.replace("if (document.getElementById('songbookLiveModal')) { _sbmViewOpen(r, { i: i }); return; }", '')],
  ['songbook-link-view-harness.js', 'the layer is put inside #sbmRoot, which redraws itself',
    s => s.replace("    modal.appendChild(host);\r\n    modal.classList.add('sbm-viewing');", "    (document.getElementById('sbmRoot') || modal).appendChild(host);\r\n    modal.classList.add('sbm-viewing');")],
  ['songbook-link-view-harness.js', 'the tiles are not held at the foot while it is open',
    s => s.replace("    modal.classList.add('sbm-viewing');\r\n", '')],
  ['songbook-link-view-harness.js', 'closing it leaves the tiles held',
    s => s.replace("      modal.classList.remove('sbm-viewing');\r\n", '')],
  ['songbook-link-view-harness.js', 'a refused site is framed anyway (a blank box)',
    s => s.replace("    if (f.mode === 'embed') { body.innerHTML = '<iframe src=\"' + escapeHtml(f.src)", "    if (f.mode !== 'image') { body.innerHTML = '<iframe src=\"' + escapeHtml(f.src)")],
  ['songbook-link-view-harness.js', 'the bar shows our storage\'s address',
    s => s.replace("    if (/\\.supabase\\.co$/i.test(site)) site = '';\r\n", '')],
  ['songbook-link-view-harness.js', 'a title is written into the bar unescaped',
    s => s.replace("'<div class=\"sbm-view__t\"><div class=\"sbm-view__title\">' + escapeHtml(r.title || 'Attachment')", "'<div class=\"sbm-view__t\"><div class=\"sbm-view__title\">' + (r.title || 'Attachment')")],
  ['songbook-link-view-harness.js', 'a PDF goes back over the whole screen',
    s => s.replace("if (r.kind === 'pdf' && typeof sbmOpenPdf === 'function') { sbmOpenPdf(r, { into: body }); return; }", "if (r.kind === 'pdf' && typeof sbmOpenPdf === 'function') { sbmOpenPdf(r); return; }")],
  ['songbook-link-view-harness.js', 'Escape under a sheet closes the layer too',
    s => s.replace("    if (document.getElementById('sbmSheet')) return;   // a sheet over it: Escape is the sheet's\r\n", '')],
  ['songbook-link-view-harness.js', 'the Files / Links tile closes the layer',
    s => s.replace("if (/sbmResources|sbmVideos|sbmOpenResource|sbmShowEveryone|sbmLinkOpenCur/.test(oc)) return;", "if (/sbmVideos|sbmOpenResource|sbmShowEveryone|sbmLinkOpenCur/.test(oc)) return;")],
  ['songbook-link-view-harness.js', 'Show everyone reopens what is open (a video restarts)',
    s => s.replace("    if (!(_sbmView && _sbmView.r && _sbmView.r.url === r.url)) _sbmShowLink(r.url, r.title || '', song.title || '', '');", "    _sbmShowLink(r.url, r.title || '', song.title || '', '');")],
  ['songbook-link-view-harness.js', 'another song leaves the layer over it',
    s => s.replace("    _sbmViewClose();   // another song: the words (gotcha 183)\r\n", '')],
  ['songbook-link-view-harness.js', 'the layer ignores the phone\'s padded column',
    s => s.replace("    return { left: r.left + pl, width: r.width - pl - pr };", "    return { left: r.left, width: r.width };")],
  ['songbook-link-view-harness.js', 'the layer runs under the tiles with no strip for them',
    s => s.replace("    var foot = tr ? Math.max(0, Math.round(vh - tr.top + 8)) : 0;", "    var foot = 0;")],

  // ---- Practice Tracks: the songbook's recordings as a playlist; a take kept to its songbook (gotcha 184)
  ['practice-tracks-playlist-harness.js', 'Practice Tracks reads every songbook\'s takes of a song',
    s => s.replace(/if \(bk\) q = q\.eq\('order_id', bk\);(\r?\n\s*q\.order\('created_at', \{ ascending: false \}\))/, '$1')],
  ['practice-tracks-playlist-harness.js', 'the line recorder reads every songbook\'s takes',
    s => s.replace(/if \(bk\) q = q\.eq\('order_id', bk\);(\r?\n\s*var me = R\._loading)/, '$1')],
  ['practice-tracks-playlist-harness.js', 'the page reads every songbook\'s takes',
    s => s.replace(/(\.in\('song_id', bases\);\r?\n\s*)if \(bk\) q = q\.eq\('order_id', bk\);/, '$1')],
  ['practice-tracks-playlist-harness.js', 'another songbook opened, the store keeps the last one\'s takes',
    s => s.replace('if (_sbmRecsBook !== bk) { _sbmRecs = {}; _sbmRecsAt = {}; _sbmRecsBook = bk; _sbmPl = null; }', '_sbmRecsBook = bk;')],
  ['practice-tracks-playlist-harness.js', 'a read landing after another songbook opened is kept',
    s => s.replace('if (_sbmRecsBook !== bk) return;   // another songbook opened meanwhile', '')],
  ['practice-tracks-playlist-harness.js', 'the line recorder keeps another songbook\'s takes',
    s => s.replace('if (R._book !== bk) { R._takes = {}; R._drafts = {}; R._loaded = {}; R._loading = {}; R._book = bk; }', 'R._book = bk;')],
  ['practice-tracks-playlist-harness.js', 'the line recorder takes a read that landed late',
    s => s.replace('if (R._book !== bk) return R._takes[songId] || {};', '')],
  ['practice-tracks-playlist-harness.js', 'a song loaded in one songbook counts as loaded in another',
    s => s.replace('return R._book === R._bookNow() && !!R._loaded[songId];', 'return !!R._loaded[songId];')],
  ['practice-tracks-playlist-harness.js', 'a take waiting to upload shows in every songbook',
    s => s.replace(".filter(function(r) { return !book || String(r.orderId || '') === String(book); })", '')],
  ['practice-tracks-playlist-harness.js', 'the Versions sheet fills Practice Tracks\' store with every songbook\'s takes',
    s => s.replace('_sbEvAll[base] = r.data || [];', '_sbEvAll[base] = r.data || []; _sbmRecs[base] = _sbEvAll[base];')],
  ['practice-tracks-playlist-harness.js', 'the Record sheet lists every songbook\'s takes',
    s => s.replace("if (orderId) q = q.eq('order_id', String(orderId));", '')],
  ['practice-tracks-playlist-harness.js', 'the playlist never goes round again',
    s => s.replace("if (loop !== 'all') return '';", "return '';")],
  ['practice-tracks-playlist-harness.js', 'the playlist plays a take that was unticked',
    s => s.replace('if (on(order[i])) return order[i];', 'return order[i];')],
  ['practice-tracks-playlist-harness.js', 'Repeat one goes on to the next take',
    s => s.replace("if (!skip && S.loop === 'one')", 'if (false)')],
  ['practice-tracks-playlist-harness.js', 'a take ending does not go on to the next',
    s => s.replace('if (h) { _sbmPlGo(h); return; }', 'if (h) { return; }')],
  ['practice-tracks-playlist-harness.js', 'Repeat is off to start',
    s => s.replace("try { loop = localStorage.getItem(_SBM_PL_LOOP) || 'all'; } catch (e) {}", "try { loop = localStorage.getItem(_SBM_PL_LOOP) || 'off'; } catch (e) {}")],
  ['practice-tracks-playlist-harness.js', 'the ticks are not kept on the device',
    s => s.replace('if (ids.length) localStorage.setItem(_SBM_PL_OFF + S.book, JSON.stringify(ids));', 'if (false) {}')],
  ['practice-tracks-playlist-harness.js', 'a song\'s tick only ever unticks',
    s => s.replace('ids.forEach(function(id) { if (all) S.off[id] = true; else delete S.off[id]; });', 'ids.forEach(function(id) { S.off[id] = true; });')],
  ['practice-tracks-playlist-harness.js', 'Play all plays the first take, ticked or not',
    s => s.replace("var first = _sbmPlStep(order, _sbmPlOn, '', 1, 'off');", "var first = order[0] || '';")],
  ['practice-tracks-playlist-harness.js', 'Stop leaves the take where it stopped',
    s => s.replace(/(try \{ p\.audio\.pause\(\); \} catch \(e\) \{\}\r?\n\s*)try \{ p\.audio\.currentTime = 0; \} catch \(e\) \{\}/, '$1')],
  ['practice-tracks-playlist-harness.js', 'back, well into a take, skips to the take before',
    s => s.replace('if (dir < 0 && p && (p.audio.currentTime || 0) > 3)', 'if (false)')],
  ['practice-tracks-playlist-harness.js', 'every song open, not the song in front',
    s => s.replace('return !!(cur && _sbBaseSongId(cur) === base);', 'return true;')],
  ['practice-tracks-playlist-harness.js', 'a song\'s takes are listed newest first',
    s => s.replace("var up = all.filter(function(r) { return !r.__waiting; }).sort(function(a, c) { return String(a.created_at || '').localeCompare(String(c.created_at || '')); });", 'var up = all.filter(function(r) { return !r.__waiting; });')],
  ['practice-tracks-playlist-harness.js', 'a song sung twice is listed twice',
    s => s.replace('if (!b || seen[b]) return;', 'if (!b) return;')],
  ['practice-tracks-playlist-harness.js', 'a take gets an element of its own (a locked phone stops at the end of it)',
    s => s.replace('var el = (!_sbmIsVideo(h.rec) || S.queue) ? _sbmPlEl() : null;', 'var el = null;')],
  ['practice-tracks-playlist-harness.js', 'the element is wired again for every take',
    s => s.replace('if (audio.__sbmWired) return;', '')],
  ['practice-tracks-playlist-harness.js', 'an element answers the first take it held',
    s => s.replace('    audio.__p = p;', '    audio.__p = audio.__p || p;')],
  ['practice-tracks-playlist-harness.js', 'the lock screen is never told',
    s => s.replace('    _sbmMs(_sbmPlayer);', '')],
  ['practice-tracks-playlist-harness.js', 'a car\'s next button does nothing',
    s => s.replace("on('nexttrack', function() { sbmPlNext(1); });", "on('nexttrack', function() {});")],
  ['practice-tracks-playlist-harness.js', 'the lock screen keeps the take after the page closes',
    s => s.replace("if (_sbmMsFor) { _sbmMsFor = ''; ms.metadata = null; ms.playbackState = 'none'; }", '')],
  ['practice-tracks-playlist-harness.js', 'a take copied in stays the other songbook\'s',
    s => s.replace('var c = { song_id: r.song_id, order_id: here,', 'var c = { song_id: r.song_id, order_id: r.order_id,')],
  ['practice-tracks-playlist-harness.js', 'a take copied in twice',
    s => s.replace('if (!r || !r.storage_path || have[r.storage_path]) return;', 'if (!r || !r.storage_path) return;')],
  ['practice-tracks-playlist-harness.js', 'a line take with no line here is copied anyway',
    s => s.replace('if (line == null) { left++; return; }', 'if (line == null) { left++; }')],
  ['practice-tracks-playlist-harness.js', 'Use on an earlier service brings no recordings',
    s => s.replace('earlier ? _sbArrBringTakes(song, r.orderId) : Promise.resolve({ ids: [], left: 0 })', 'Promise.resolve({ ids: [], left: 0 })')],
  ['practice-tracks-playlist-harness.js', 'a saved version brings no recordings',
    s => s.replace('(from ? _sbArrBringTakes(song, from) : Promise.resolve({ ids: [], left: 0 }))', 'Promise.resolve({ ids: [], left: 0 })')],
  ['practice-tracks-playlist-harness.js', 'Undo of Use leaves the recordings it brought',
    s => s.replace(/(_sbArrDropMarks\(song, ids\);\r?\n\s*)_sbArrDropTakes\(song, t\.ids\);/, '$1')],
  ['practice-tracks-playlist-harness.js', 'a file another songbook\'s take names is removed',
    s => s.replace('if (!r || r.error || (r.data || []).length) return false;', 'if (!r || r.error) return false;')],
  ['practice-tracks-playlist-harness.js', 'Practice Tracks\' delete removes the file whoever else names it',
    s => s.replace('return window.lhcRecFileFree(sup, h.rec.storage_path);', 'return sup.storage.from(LHC_SUPABASE_BUCKET).remove([h.rec.storage_path]);')],
  ['practice-tracks-playlist-harness.js', 'a take moved removes the old file whoever else names it',
    s => s.replace('return window.lhcRecFileFree(sup, old);', 'return sup.storage.from(LHC_SUPABASE_BUCKET).remove([old]);')],
  ['practice-tracks-playlist-harness.js', 'a song\'s tick shows ticked when only some are',
    s => s.replace("(onN === ids.length ? ' is-on' : onN ? ' is-some' : '')", "(onN ? ' is-on' : '')")],
  ['practice-tracks-playlist-harness.js', 'a closed song still lists its takes',
    s => s.replace("(open ? '<div class=\"sbm-pl__takes\">'", "(true ? '<div class=\"sbm-pl__takes\">'")],
  ['practice-video-playlist-harness.js', 'the message carries no link',
    s => s.replace("if (o.link) lines.push('Play them all: ' + o.link);", '')],
  ['practice-video-playlist-harness.js', 'the songbook\'s link opens with the device\'s old ticks',
    s => s.replace('if (all) S.off = {};', 'if (all) {}')],
  ['practice-video-playlist-harness.js', 'the songbook\'s link does not cue Play all',
    s => s.replace('      S.cue = true;', '')],
  ['practice-video-playlist-harness.js', 'a /p/ link with no takes is nothing on the page',
    s => s.replace('var m = /^([A-Za-z][A-Za-z0-9_.:-]{0,120})(?:~((?:[A-Za-z0-9_-]{6})+))?$/.exec(String(code || \'\'));', 'var m = /^([A-Za-z][A-Za-z0-9_.:-]{0,120})~((?:[A-Za-z0-9_-]{6})+)$/.exec(String(code || \'\'));')],
  ['practice-video-playlist-harness.js', 'the page does not write sbPlay=all',
    s => s.replace("(x.takes.length ? x.takes.join('.') : 'all')", "x.takes.join('.')")],
  ['practice-video-playlist-harness.js', 'the songbook\'s link has no songbook in it',
    s => s.replace("+ '/p/' + b : '';", "+ '/p/' : '';")],
];

let caught = 0, missed = 0, stale = 0;

// --only=<text> runs just the cases whose harness or description holds that
// text, for iterating on one change. The full pass writes a ~9MB file and
// spawns a node process PER CASE, and there are over a thousand of them, so
// on this machine it is minutes rather than the three seconds the comment
// above remembers. A filtered run says so in its last line and is never to
// be read as a green suite -- `npm run check` always runs the lot.
const ONLY = (process.argv.slice(2).find(a => a.indexOf('--only=') === 0) || '').slice(7).toLowerCase();
// LHC_MUTATION_SHARD=<k>/<n> runs every n-th case, starting at the k-th (k
// counts from 1), so CI can spread the pass over n machines at once
// (.github/workflows/check.yml). The n shards together are every case,
// each once. Like --only, a shard is never a green suite on its own: the
// workflow is green only when every shard is. A spec that does not parse is
// refused rather than ignored -- a shard that quietly ran every case would
// be slow, and one that ran none would be a false green.
const SHARD_SPEC = process.env.LHC_MUTATION_SHARD || '';
let SHARD = null;
if (SHARD_SPEC) {
  const m = SHARD_SPEC.match(/^(\d+)\/(\d+)$/);
  if (!m || +m[1] < 1 || +m[1] > +m[2]) {
    console.error('LHC_MUTATION_SHARD=' + SHARD_SPEC + ' is not <k>/<n> with 1 <= k <= n.');
    process.exit(2);
  }
  SHARD = { k: +m[1], n: +m[2] };
}
const PICKED = CASES.map((c, i) => i)
  .filter(i => !ONLY || (CASES[i][0] + ' ' + CASES[i][1]).toLowerCase().indexOf(ONLY) >= 0)
  .filter((i, pos) => !SHARD || pos % SHARD.n === SHARD.k - 1);

console.log('mutation test: break it, and see whether the harness notices' + String.fromCharCode(10));
if (ONLY) console.log('  (only: ' + ONLY + ' -- ' + PICKED.length + ' of ' + CASES.length + ' cases)' + String.fromCharCode(10));
if (SHARD) console.log('  (shard ' + SHARD.k + ' of ' + SHARD.n + ' -- ' + PICKED.length + ' of ' + CASES.length + ' cases)' + String.fromCharCode(10));

// LHC_CHECK_PROGRESS=1 (set by tools/ci-check.js) prints how far the pass
// has got while it runs. The verdicts below are printed only at the end, in
// order, so without this a CI log sits silent for many minutes.
const PROGRESS = !!process.env.LHC_CHECK_PROGRESS;
const PROGRESS_EVERY = Math.max(1, Math.round(PICKED.length / 20));
const T0 = Date.now();
let done = 0;

// Run the cases concurrently.
//
// Each one writes a 5MB file and spawns a node process that reads it, so
// one at a time took 48 seconds -- longer than the entire rest of the suite
// and enough to undo the work that got `npm run check` down from 136s. They
// do not depend on each other, so there is no reason to queue them.
//
// Each case gets its OWN temp file. Sharing one path across parallel runs
// would have every harness reading whichever mutation was written last.
const LIMIT = Math.max(2, Math.min(8, (os.cpus() || { length: 4 }).length));

function runCase(i) {
  const [harness, what, mutate] = CASES[i];
  const mutated = mutate(SRC);
  if (mutated === SRC) {
    // The code moved and the mutation no longer applies, so this case is
    // testing nothing. Reported, not skipped.
    return Promise.resolve({ i, harness, what, verdict: 'stale' });
  }
  const tmp = TMP.replace(/\.html$/, '-' + i + '.html');
  fs.writeFileSync(tmp, mutated);
  return new Promise(resolve => {
    execFile('node', [path.join(ROOT, 'tools', harness), tmp], (err) => {
      try { fs.unlinkSync(tmp); } catch (e) {}
      resolve({ i, harness, what, verdict: err ? 'caught' : 'missed' });
    });
  });
}

(async () => {
  const results = new Array(PICKED.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(LIMIT, PICKED.length) }, async () => {
    while (next < PICKED.length) {
      const n = next++;
      results[n] = await runCase(PICKED[n]);
      done++;
      if (PROGRESS && (done % PROGRESS_EVERY === 0 || done === PICKED.length)) {
        console.log('  ... ' + done + ' of ' + PICKED.length + ' cases run, ' +
                    Math.round((Date.now() - T0) / 1000) + 's');
      }
    }
  }));

  // Reported in the order they are written above, not the order they
  // finished, so the output is the same every run.
  for (const r of results) {
    if (r.verdict === 'stale') {
      console.log('  STALE ' + r.harness.padEnd(34) + r.what);
      console.log('        the edit matched nothing -- update the anchor, it is proving nothing now');
      stale++;
    } else if (r.verdict === 'caught') {
      caught++;
      console.log('  ok    ' + r.harness.padEnd(34) + r.what);
    } else {
      missed++;
      console.log('  MISS  ' + r.harness.padEnd(34) + r.what);
      console.log('        the harness stayed green with this broken. It is not guarding it.');
    }
  }

  console.log(String.fromCharCode(10) + '='.repeat(66));
  console.log(caught + ' caught, ' + missed + ' missed, ' + stale + ' stale');
  if (ONLY) console.log('ONLY ' + PICKED.length + ' of ' + CASES.length + ' cases were run -- this is not a green suite.');
  else if (SHARD) console.log('SHARD ' + SHARD.k + ' of ' + SHARD.n + ': ' + PICKED.length + ' of ' + CASES.length + ' cases were run -- the other shards run the rest.');
  else if (!missed && !stale) console.log('Every guarded behaviour is actually guarded.');
  process.exit(missed || stale ? 1 : 0);
})();

// A practice track's short link (gotcha 167). From the operator
// (2026-12-15): a playlist of recordings shared on WhatsApp, "line by line
// ... number, name of songs - link (shortened) to direct to the song", with
// the WhatsApp picture showing the tracks.
//
//   /t/<book>~<take>              one take
//   /p/<book>~<take><take>...     a playlist of them, sixty at most
//   /p/<book>                     every recording in the songbook (2026-12-16:
//                                 "No need to give individual song links ...
//                                 The link will take them to the full
//                                 recording", gotcha 180)
//
// <book> is the songbook in a few letters ('o' and an order's number in base
// 36, 's' a standalone book's; 'O' / 'S' and the id as it is otherwise), and
// <take> a take's id in six letters: the first nine hex digits of its uuid,
// 36 bits, which is unique among a church's recordings many times over. The
// page writes the same codes (window.lhcTrackLink, the script after <base> in
// Index.html), and tools/practice-video-playlist-harness.js runs both over the
// same links.
//
// A person is sent on at once to the link the app reads (?sb=&sbTake= or
// &sbPlay=), with no database read; a preview fetcher (WhatsApp and the like)
// gets the tags alone, read from the database, with a picture of the tracks
// from /api/og?tr=.

import { NextRequest, NextResponse } from 'next/server';
import {
  Rest, plain, clip, isPreviewFetcher, supabaseRest, supabaseConfig, within,
  shapeOf, SIZES, DEFAULT_SHAPE, Shape, metaTags, previewDoc, shareUrl, SITE_NAME, loadTarget,
} from './linkPreview';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ID = /^[A-Za-z0-9_.:-]{1,120}$/;

// ---------------------------------------------------------------- the codes
export function bookCode(key: string): string {
  const m = /^(order|sb)-(.+)$/.exec(String(key || ''));
  if (!m) return '';
  const k = m[1] === 'order' ? 'o' : 's', id = m[2];
  const n = (k === 'o' ? /^order_([1-9]\d{0,14})$/ : /^sb_([1-9]\d{0,14})$/).exec(id);
  if (n) return k + Number(n[1]).toString(36);
  return ID.test(id) ? k.toUpperCase() + id : '';
}
export function unbook(code: string): string {
  code = String(code || '');
  const k = code.charAt(0), rest = code.slice(1);
  if ((k === 'o' || k === 's') && /^[0-9a-z]{1,11}$/.test(rest)) {
    const n = parseInt(rest, 36);
    if (!(n > 0) || n > 999999999999999) return '';
    return k === 'o' ? 'order-order_' + n : 'sb-sb_' + n;
  }
  if ((k === 'O' || k === 'S') && ID.test(rest)) return (k === 'O' ? 'order-' : 'sb-') + rest;
  return '';
}
export function takeCode(uuid: string): string {
  const h = String(uuid || '').toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(h)) return '';
  let n = parseInt(h.slice(0, 9), 16), out = '';
  for (let i = 0; i < 6; i++) { out = B64.charAt(n % 64) + out; n = Math.floor(n / 64); }
  return out;
}
export function takeRange(code: string): [string, string] | null {
  code = String(code || '');
  if (!/^[A-Za-z0-9_-]{6}$/.test(code)) return null;
  let n = 0;
  for (let i = 0; i < 6; i++) n = n * 64 + B64.indexOf(code.charAt(i));
  let h = n.toString(16);
  while (h.length < 9) h = '0' + h;
  const f = (x: string) => x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  return [f(h + '00000000000000000000000'), f(h + 'fffffffffffffffffffffff')];
}

export type TrackLink = { kind: 't' | 'p'; book: string; takes: string[]; code: string };
export function parseTrack(kind: string, code: string): TrackLink | null {
  const c = String(code || '');
  const m = /^([A-Za-z][A-Za-z0-9_.:-]{0,120})(?:~((?:[A-Za-z0-9_-]{6})+))?$/.exec(c);
  if (!m || (kind !== 't' && kind !== 'p')) return null;
  const book = unbook(m[1]);
  if (!book) return null;
  // No takes: the songbook's every recording ('p' only).
  const takes = m[2] ? (m[2].match(/.{6}/g) || []) : [];
  if (kind === 't' ? takes.length !== 1 : takes.length > 60) return null;
  return { kind, book, takes, code: c };
}
// The picture's own name for a link: 't.<code>' or 'p.<code>'.
export function trOf(x: TrackLink): string { return x.kind + '.' + x.code; }
export function parseTr(v: string | null | undefined): TrackLink | null {
  const m = /^([tp])\.(.+)$/.exec(String(v || ''));
  return m ? parseTrack(m[1], m[2]) : null;
}
// What the app reads: the songbook, and the take or the list.
export function appQuery(x: TrackLink): string {
  return '?sb=' + encodeURIComponent(x.book) + (x.kind === 't' ? '&sbTake=' + x.takes[0] : '&sbPlay=' + (x.takes.length ? x.takes.join('.') : 'all'));
}
// The songbook's order id as song_recordings.order_id holds it: a service's
// order id, or a standalone songbook's pseudo-order (gotcha 15).
export function bookOrderId(book: string): string {
  const m = /^(order|sb)-(.+)$/.exec(String(book || ''));
  if (!m) return '';
  return m[1] === 'order' ? m[2] : 'standalone_' + m[2];
}

// ---------------------------------------------------------------- the rows
export type TrackRow = { id: string; song_id: string; name?: string | null; storage_path?: string | null; duration_sec?: number | string | null; created_at?: string | null };
export type TracksModel = {
  kind: 't' | 'p';
  book: string;
  tracks: { song: string; take: string; dur: string; video: boolean }[];
  // A songbook's every recording (/p/<book>): its songs in sung order, how
  // many recordings each, their length together, and whether all are videos.
  songs?: { song: string; n: number; dur: string; video: boolean }[];
};
export function fmtDur(sec: unknown): string {
  const s = Math.round(Number(sec) || 0), m = Math.floor(s / 60), r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}
export function isVideoPath(p: unknown): boolean { return /\/video\/[^/]+$/.test(String(p || '').split('?')[0]); }
// The take each code stands for, in the link's order (pure): the newest of
// the rows its code covers; a take named twice is listed once.
export function pickRows(rows: TrackRow[], codes: string[]): TrackRow[] {
  const out: TrackRow[] = [];
  codes.forEach((c) => {
    const hit = (rows || []).filter((r) => takeCode(String(r && r.id)) === c)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
    if (hit && out.indexOf(hit) === -1) out.push(hit);
  });
  return out;
}
// A take's name as a person reads it: the one it was given, without the
// file's extension an import keeps.
export function takeName(r: TrackRow): string {
  return plain(String((r && r.name) || '').replace(/\.[a-z0-9]{2,5}$/i, '')) || 'Recording';
}

const enc = encodeURIComponent;
const inList = (ids: string[]) => 'in.(' + ids.map((id) => '"' + String(id).replace(/["\\]/g, '') + '"').join(',') + ')';

// A songbook's recordings by song (pure): the songs in the order the book
// sings them (sung: their titles), a song it no longer sings after them, by
// its first take.
export function songsOf(rows: TrackRow[], title: Record<string, string>, sung: string[]): NonNullable<TracksModel['songs']> {
  const by: Record<string, TrackRow[]> = {}, first: string[] = [];
  (rows || []).forEach((r) => {
    const k = String(r && r.song_id);
    if (!by[k]) { by[k] = []; first.push(k); }
    by[k].push(r);
  });
  const at = (k: string) => { const i = sung.indexOf(title[k] || ''); return i < 0 ? Infinity : i; };
  return first.slice().sort((a, b) => (at(a) !== at(b) ? (at(a) < at(b) ? -1 : 1) : first.indexOf(a) - first.indexOf(b))).map((k) => ({
    song: title[k] || 'A song',
    n: by[k].length,
    dur: fmtDur(by[k].reduce((t, r) => t + (Number(r.duration_sec) || 0), 0)),
    video: by[k].every((r) => isVideoPath(r.storage_path)),
  }));
}
async function loadBook(rest: Rest, x: TrackLink): Promise<{ model: TracksModel; version: string } | null> {
  const oid = bookOrderId(x.book);
  if (!oid) return null;
  const kind = x.book.indexOf('order-') === 0 ? 'order' : 'sb';
  const id = x.book.replace(/^(order|sb)-/, '');
  try {
    const [rows, book] = await Promise.all([
      rest('song_recordings?select=id,song_id,name,storage_path,duration_sec,created_at&order_id=eq.' + enc(oid) + '&order=created_at.asc&limit=1000'),
      loadTarget(rest, { kind: 'songbook', book: kind, id, song: '' }, undefined, { lite: true }).catch(() => null),
    ]);
    if (!(rows as TrackRow[]).length) return null;
    const songIds = Array.from(new Set((rows as TrackRow[]).map((r) => String(r.song_id))));
    let songs: any[] = [];
    try { songs = await rest('songs?select=id,title&id=' + enc(inList(songIds))); } catch (e) { songs = []; }
    const title: Record<string, string> = {};
    songs.forEach((s) => { if (s && s.id) title[String(s.id)] = plain(s.title); });
    const sb = book && book.kind === 'songbook' ? book.model : null;
    const model: TracksModel = {
      kind: 'p', book: sb ? sb.title : '', tracks: [],
      songs: songsOf(rows as TrackRow[], title, sb ? sb.songs.map((s) => s.title) : []),
    };
    let h = 0;
    const sig = (rows as TrackRow[]).map((r) => r.id + ':' + (r.duration_sec || '')).join(',') + '|' + model.book + '|' + (model.songs || []).map((s) => s.song).join(',');
    for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    return { model, version: (h >>> 0).toString(36) };
  } catch (e) {
    return null;
  }
}

// Reads what a link names; null when nothing of it can be read.
export async function loadTracks(rest: Rest, x: TrackLink): Promise<{ model: TracksModel; version: string } | null> {
  if (!x.takes.length) return loadBook(rest, x);
  const ors = x.takes.map((c) => { const r = takeRange(c); return r ? 'and(id.gte.' + r[0] + ',id.lte.' + r[1] + ')' : ''; }).filter(Boolean);
  if (!ors.length) return null;
  const id = x.book.replace(/^(order|sb)-/, '');
  try {
    const [rows, books] = await Promise.all([
      rest('song_recordings?select=id,song_id,name,storage_path,duration_sec,created_at&or=' + enc('(' + ors.join(',') + ')')),
      (x.book.indexOf('order-') === 0
        ? rest('orders?select=id,title&id=eq.' + enc(id) + '&limit=1')
        : rest('songbooks?select=id,name&id=eq.' + enc(id) + '&limit=1')).catch(() => [] as any[]),
    ]);
    const picked = pickRows(rows as TrackRow[], x.takes);
    if (!picked.length) return null;
    const songIds = Array.from(new Set(picked.map((r) => String(r.song_id))));
    let songs: any[] = [];
    try { songs = await rest('songs?select=id,title&id=' + enc(inList(songIds))); } catch (e) { songs = []; }
    const title: Record<string, string> = {};
    songs.forEach((s) => { if (s && s.id) title[String(s.id)] = plain(s.title); });
    const b = (books as any[])[0] || {};
    const model: TracksModel = {
      kind: x.kind,
      book: plain(b.title || b.name || ''),
      tracks: picked.map((r) => ({ song: title[String(r.song_id)] || 'A song', take: takeName(r), dur: fmtDur(r.duration_sec), video: isVideoPath(r.storage_path) })),
    };
    let h = 0;
    const sig = picked.map((r) => r.id + ':' + (r.name || '') + ':' + (r.duration_sec || '')).join(',') + '|' + model.book;
    for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    return { model, version: (h >>> 0).toString(36) };
  } catch (e) {
    return null;
  }
}

export function tracksMeta(m: TracksModel | null, kind: 't' | 'p'): { title: string; description: string; alt: string } {
  if (!m) {
    return kind === 't'
      ? { title: 'A practice track — ' + SITE_NAME, description: 'Open it to play it in the Songbook.', alt: 'A practice track' }
      : { title: 'Practice tracks — ' + SITE_NAME, description: 'Open them to play them in the Songbook, one after another.', alt: 'Practice tracks' };
  }
  if (m.songs) {
    const total = m.songs.reduce((t, s) => t + s.n, 0), names = m.songs.map((s) => s.song);
    return {
      title: clip('Practice tracks' + (m.book ? ' — ' + m.book : ''), 110),
      description: clip(total + ' recording' + (total === 1 ? '' : 's') + ' of ' + names.length + ' song' + (names.length === 1 ? '' : 's') + ': ' + names.join(', ') + '. Tap to play them in the Songbook.', 200),
      alt: 'Practice tracks: ' + clip(names.join(', '), 150),
    };
  }
  const n = m.tracks.length, songs: string[] = [];
  m.tracks.forEach((t) => { if (songs.indexOf(t.song) === -1) songs.push(t.song); });
  if (m.kind === 't' || n === 1) {
    const t = m.tracks[0];
    return {
      title: clip(t.song + ' — practice ' + (t.video ? 'video' : 'track'), 110),
      description: clip([t.take, t.dur, m.book].filter(Boolean).join(' · ') + '. Tap to play it in the Songbook.', 200),
      alt: 'Practice track: ' + t.song,
    };
  }
  return {
    title: clip('Practice tracks' + (m.book ? ' — ' + m.book : ''), 110),
    description: clip(n + ' tracks: ' + songs.join(', ') + '. Tap to play them in the Songbook, one after another.', 200),
    alt: 'Practice tracks: ' + clip(songs.join(', '), 150),
  };
}

// The picture's address, carrying the link and, once read, its version.
export function tracksImage(origin: string, x: TrackLink, opts: { v?: string; shape?: Shape; bypass?: string } = {}): string {
  const p = new URLSearchParams();
  p.set('tr', trOf(x));
  if (opts.shape && opts.shape !== DEFAULT_SHAPE) p.set('shape', opts.shape);
  if (opts.v) p.set('v', opts.v);
  if (opts.bypass) p.set('x-vercel-protection-bypass', opts.bypass);
  return origin.replace(/\/+$/, '') + '/api/og?' + p.toString();
}

// ---------------------------------------------------------------- the route
// Both routes (/t/[code], /p/[code]) answer through this. `rest` is for the
// harness; the route reads the database through the page's own key.
export async function trackRoute(req: NextRequest | Request, kind: 't' | 'p', code: string, rest?: Rest): Promise<Response> {
  const url = new URL(req.url);
  let c = String(code || '');
  try { c = decodeURIComponent(c); } catch (e) { /* as it came */ }
  const x = parseTrack(kind, c);
  if (!x) return NextResponse.redirect(url.origin + '/', 302);
  const target = url.origin + '/' + appQuery(x);
  const fetcher = isPreviewFetcher(req.headers.get('user-agent')) && url.searchParams.get('full') !== '1';
  if (!fetcher) return NextResponse.redirect(target, 302);
  const cfg = supabaseConfig(process.env);
  const got = await within(loadTracks(rest || supabaseRest(cfg.url, cfg.key, 2500), x), 4000, null);
  const shape = shapeOf(url.searchParams.get('ogshape'));
  const [width, height] = SIZES[shape];
  const m = tracksMeta(got ? got.model : null, kind);
  const image = tracksImage(url.origin, x, { v: got ? got.version : '', shape, bypass: url.searchParams.get('x-vercel-protection-bypass') || '' });
  const tags = metaTags({ title: m.title, description: m.description, alt: m.alt, url: shareUrl(url.toString()), image, width, height });
  return new NextResponse(previewDoc(tags, m.title, target), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

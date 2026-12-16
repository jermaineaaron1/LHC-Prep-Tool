// Link previews for a shared liturgy or songbook (gotcha 148).
//
// WhatsApp -- and Telegram, iMessage, Slack, Facebook -- builds a link's
// preview from the Open Graph tags in the HTML the server returns. It runs no
// script, so a tag the page writes for itself is never seen. app/route.ts
// writes the tags into the page as it serves it, and /api/og draws the
// picture they name with next/og (Satori), never server-side Chrome: that
// quota is the church's and nearly spent.
//
// Everything in this file is pure, so tools/link-preview-harness.js runs it
// against stubs: what a link names, the tags, the rows read from Supabase
// made into a model of the liturgy or the songbook, and how many rows of it a
// card has room for. The cards themselves are app/api/_lib/previewCards.ts.

// ---------------------------------------------------------------- the size
// WhatsApp Web shows a link's picture in a square frame about 275px a side
// and cuts a taller picture to that square (measured from the operator's
// screenshot, 2026-12-16), so the default is the square: the whole card is
// seen. The others stay, for &ogshape= on a link, to see what an app makes
// of each.
export const SIZES = {
  landscape: [1200, 630],
  square: [1080, 1080],
  portrait: [1080, 1350],
  tall: [1080, 1620],
  story: [1080, 1920],
} as const;
export type Shape = keyof typeof SIZES;
export const DEFAULT_SHAPE: Shape = 'square';

export function shapeOf(v: string | null | undefined): Shape {
  const s = String(v || '').trim() as Shape;
  return Object.prototype.hasOwnProperty.call(SIZES, s) ? s : DEFAULT_SHAPE;
}

// ---------------------------------------------------------------- the link
// The ids the app makes: order_1796785111500, sb_1793111455571, wo-song-...,
// sbsong_<song>_<n>, <song>--<suffix>. Anything else names nothing.
const ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;
function idOf(v: string | null | undefined): string {
  const s = String(v || '').trim();
  return ID_RE.test(s) ? s : '';
}

export type Target =
  | { kind: 'liturgy'; id: string; view: 'builder' | 'liturgy' }
  | { kind: 'songbook'; book: 'order' | 'sb'; id: string; song: string }
  | { kind: 'app' };

// What a shared link names, read as the page's own deep-link reader reads it
// (Index.html: __DEEPLINK_SONGBOOK, __DEEPLINK_ORDER, __DEEPLINK_VIEW):
//   ?sb=order-<id>[&sbSong=<entry>]  a service's songbook
//   ?sb=sb-<id> | ?sb=<id>           a standalone songbook
//   ?order=<id>&view=songs           the service's songbook (Song Order's old share)
//   ?order=<id>[&view=builder|liturgy]  the liturgy
// Everything else -- ?lib=, ?playlist=, the bare app -- is the app.
export function linkTarget(q: URLSearchParams): Target {
  const sb = String(q.get('sb') || '').trim();
  if (sb) {
    const song = idOf(q.get('sbSong'));
    if (/^order-/.test(sb)) {
      const id = idOf(sb.slice(6));
      if (id) return { kind: 'songbook', book: 'order', id, song };
    } else {
      const id = idOf(sb.replace(/^sb-/, ''));
      if (id) return { kind: 'songbook', book: 'sb', id, song };
    }
  }
  const order = idOf(q.get('order'));
  if (order) {
    const view = String(q.get('view') || '').trim();
    if (view === 'songs') return { kind: 'songbook', book: 'order', id: order, song: '' };
    return { kind: 'liturgy', id: order, view: view === 'builder' ? 'builder' : 'liturgy' };
  }
  return { kind: 'app' };
}

// The fetchers that ask for a preview. Only these wait for a database read,
// and only these are given the small page (previewDoc): a person opening the
// link gets the app at once, with tags that need no read. No name here may be
// in an app's own browser's user agent -- Pinterest's, Snapchat's, Viber's,
// LINE's and KakaoTalk's in-app browsers carry their names -- or a person
// would be handed the small page instead of the app.
const PREVIEW_UA = /WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|Slack-ImgProxy|Discordbot|LinkedInBot|Pinterestbot|redditbot|Embedly|SkypeUriPreview|Iframely|vkShare|KakaoTalk-Scrap|Googlebot|bingbot|Applebot|DuckDuckBot|Mastodon|Bluesky|Cardyb|MicrosoftPreview|Google-PageRenderer/i;
export function isPreviewFetcher(ua: string | null | undefined): boolean {
  return PREVIEW_UA.test(String(ua || ''));
}

// The picture's address. It carries the same names as the link it is for, so
// /api/og reads it with linkTarget too; v changes when the order does, so a
// cache never keeps an old picture under a new liturgy.
export function imageUrl(origin: string, t: Target, opts: { v?: string; shape?: Shape; bypass?: string } = {}): string {
  const p = new URLSearchParams();
  if (t.kind === 'liturgy') { p.set('order', t.id); p.set('view', t.view); }
  else if (t.kind === 'songbook') {
    p.set('sb', (t.book === 'order' ? 'order-' : 'sb-') + t.id);
    if (t.song) p.set('sbSong', t.song);
  }
  if (opts.shape && opts.shape !== DEFAULT_SHAPE) p.set('shape', opts.shape);
  if (opts.v) p.set('v', opts.v);
  // A preview deployment is behind Vercel's protection: a link that carried
  // the bypass hands it on, or the fetcher gets a login page for a picture.
  if (opts.bypass) p.set('x-vercel-protection-bypass', opts.bypass);
  const qs = p.toString();
  return origin.replace(/\/+$/, '') + '/api/og' + (qs ? '?' + qs : '');
}

// ---------------------------------------------------------------- the tags
export function esc(s: string): string {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export type Meta = {
  title: string; description: string; url: string;
  image: string; width: number; height: number; alt: string;
};
export const SITE_NAME = 'LHC Worship Prep';

export function metaTags(m: Meta): string {
  const p = (k: string, v: string) => '<meta property="' + k + '" content="' + esc(v) + '">';
  const n = (k: string, v: string) => '<meta name="' + k + '" content="' + esc(v) + '">';
  return [
    p('og:type', 'website'), p('og:site_name', SITE_NAME),
    p('og:title', m.title), p('og:description', m.description), p('og:url', m.url),
    p('og:image', m.image), p('og:image:secure_url', m.image), p('og:image:type', 'image/png'),
    p('og:image:width', String(m.width)), p('og:image:height', String(m.height)), p('og:image:alt', m.alt),
    n('twitter:card', 'summary_large_image'), n('twitter:title', m.title),
    n('twitter:description', m.description), n('twitter:image', m.image), n('twitter:image:alt', m.alt),
    n('description', m.description),
  ].join('\n  ');
}

// The tags go straight after the <title>, near the top of a 7 MB page: a
// fetcher reads only so far. Replaced through a FUNCTION: a string
// replacement reads "$&" and "$1" in it, and a service may be named with a $.
export function injectMeta(html: string, tags: string, title?: string): string {
  let done = false;
  let out = html.replace(/<title>[^<]*<\/title>/, (m) => {
    done = true;
    return (title ? '<title>' + esc(title) + '</title>' : m) + '\n  ' + tags;
  });
  if (!done) out = html.replace(/<head[^>]*>/i, (m) => { done = true; return m + '\n  ' + tags; });
  return out;
}

// What a preview fetcher is given: the tags and nothing else, about 2 KB.
// The app is 9 MB (2.3 MB compressed, its <head> alone 319 KB), and
// WhatsApp fetches a preview from the SENDER's phone, often on mobile data,
// while the message is being typed: a preview that has not come by the time
// Send is pressed is sent without one. Nothing in it runs; its link opens
// the app (?full=1 serves the app whoever asks, should a person ever be
// taken for a fetcher).
export function previewDoc(tags: string, title: string, href: string): string {
  const u = new URL(href);
  u.searchParams.set('full', '1');
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '  <title>' + esc(title) + '</title>\n  ' + tags + '\n</head>\n' +
    '<body><p><a href="' + esc(u.toString()) + '">' + esc(title) + '</a></p></body>\n</html>\n';
}

// ---------------------------------------------------------------- the rows
export type OrderRow = {
  id: string; title?: string | null; type?: string | null; service_date?: string | null;
  occasion?: string | null; created_date?: string | null; last_edited?: string | null;
  template?: any;
};
// order_items as /api/og and the page ask for them: the JSON they need picked
// out by PostgREST (customizations->serviceSections, content->>subLabel...).
export type ItemRow = {
  id: string; item_type: string; section_id?: string | null; sort_order?: number | null;
  source_id?: string | null; title?: string | null;
  sections?: string[] | null; steps?: number | string | null;
  sub?: string | null; ctype?: string | null; ctext?: string | null;
};
export const ITEM_SELECT = 'id,item_type,section_id,sort_order,source_id,title,' +
  'sections:customizations->serviceSections,steps:customizations->transposeSteps,' +
  'sub:content->>subLabel,ctype:content->>type,ctext:content->>text';
export type LibSong = { id: string; title?: string | null; key?: string | null };
export type BookRow = { id: string; name?: string | null; song_ids?: string[] | null; items?: any[] | null; created_date?: string | null };

// A name as a person reads it: full-width punctuation made plain (a
// converted Word liturgy names a section "Preparatory Hymn：", which the
// serif face has no glyph for), runs of spaces one.
export function plain(s: unknown): string {
  let t = String(s == null ? '' : s);
  try { t = t.normalize('NFKC'); } catch (e) { /* an engine without it */ }
  return t.replace(/\s+/g, ' ').trim();
}
export function clip(s: string, n: number): string {
  const t = plain(s);
  return t.length <= n ? t : t.slice(0, Math.max(1, n - 1)).replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '') + '…';
}

// ---------------------------------------------------------------- the date
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Index.html's _monthFromDateStr: the first three letters in a row.
export function monthOf(s: string): number {
  const m = String(s || '').match(/([A-Za-z]{3})/);
  return m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
}
// The year of an order's service: the title's, then the service date's own,
// else the year it was made -- the next one when the service falls more than
// 60 days before it was made. Index.html's _yearForOrder / _woYearMade (gotcha
// 100), never today's.
export function orderYear(o: OrderRow, now?: Date): number {
  const m = String(o.title || '').match(/\b(20\d{2})\b/) || String(o.service_date || '').match(/\b(20\d{2})\b/);
  if (m) return parseInt(m[1], 10);
  const made = Date.parse(String(o.created_date || ''));
  if (!isNaN(made)) {
    let year = new Date(made).getUTCFullYear();
    const ds = String(o.service_date || '').replace(/\b(19|20)\d{2}\b/g, ' ');
    const mo = monthOf(ds), dm = ds.match(/\b(\d{1,2})\b/);
    if (mo >= 0 && dm && Date.UTC(year, mo, parseInt(dm[1], 10)) < made - 60 * 86400000) year++;
    return year;
  }
  return (now || new Date()).getUTCFullYear();
}
export type Ymd = { y: number; m: number; d: number };
export function serviceDay(o: OrderRow, now?: Date): Ymd | null {
  const s = String(o.service_date || '').trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return { y: +iso[1], m: +iso[2] - 1, d: +iso[3] };
  const mo = monthOf(s), day = /\b(\d{1,2})\b/.exec(s);
  if (mo < 0 || !day) return null;
  return { y: orderYear(o, now), m: mo, d: +day[1] };
}
// "Thursday, 24 December 2026", as the Liturgy Book's head has it, written
// out by hand: Node's ICU and Chrome's disagree on the comma.
export function longDate(t: Ymd | null): string {
  if (!t) return '';
  const w = new Date(Date.UTC(t.y, t.m, t.d)).getUTCDay();
  return DAY_NAMES[w] + ', ' + t.d + ' ' + MONTH_NAMES[t.m] + ' ' + t.y;
}
// The roster's key for that date ("Dec 24"); its evening services are
// "Dec 31 PM" and are not looked up.
export function rosterKey(t: Ymd | null): string {
  return t ? MONTH_NAMES[t.m].slice(0, 3) + ' ' + t.d : '';
}
// The days the roster's header names by the date alone (gotcha 135), for an
// order whose liturgical day was never typed.
export function dayByDate(t: Ymd | null): { day: string; color: string } | null {
  if (!t) return null;
  if (t.m === 11 && t.d === 24) return { day: 'Christmas Eve', color: 'White' };
  if (t.m === 11 && t.d === 25) return { day: 'Christmas Day', color: 'White' };
  return null;
}
// The roster's liturgical cell is JSON as a STRING (gotcha 77); a cell typed
// by hand is the plain text it says.
export function litCell(v: unknown): { day: string; color: string } {
  if (v && typeof v === 'object') { const o = v as any; return { day: plain(o.day), color: plain(o.color) }; }
  const s = String(v == null ? '' : v);
  try { const o = JSON.parse(s); if (o && typeof o === 'object') return { day: plain(o.day), color: plain(o.color) }; } catch (e) { /* plain text */ }
  return { day: plain(s), color: '' };
}
// An altar colour as a colour to draw with. White is drawn as gold: white on
// a white page is nothing.
export function altarHex(color: string): string {
  const c = String(color || '').toLowerCase();
  if (/purple|violet/.test(c)) return '#6b3fa0';
  if (/blue/.test(c)) return '#2b5aa8';
  if (/scarlet/.test(c)) return '#8b1a1a';
  if (/red/.test(c)) return '#b3261e';
  if (/rose|pink/.test(c)) return '#c25b86';
  if (/green/.test(c)) return '#2f7d4f';
  if (/black/.test(c)) return '#2b2b2b';
  return '#b88e2f';
}

// ---------------------------------------------------------------- keys
const CHORD_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_TO_SHARP: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' };
// The key a song is sung in: Index.html's transposeChord over the library
// key, the root moved and written with sharps, the rest kept.
export function sungKey(key: string, steps: unknown): string {
  let k = String(key || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const n = parseInt(String(steps == null ? '' : steps), 10) || 0;
  if (!k || !n) return k;
  const m = k.match(/^([A-G][#b]?)(.*)/);
  if (!m) return k;
  const root = FLAT_TO_SHARP[m[1]] || m[1];
  const i = CHORD_NOTES.indexOf(root);
  if (i < 0) return k;
  k = CHORD_NOTES[(i + n + 120) % 12] + m[2];
  return k;
}

// ---------------------------------------------------------------- sections
// An order type's own sections, when it kept no layout: Index.html's
// orderStructures, titles only (the harness holds the two together).
export const TYPE_SECTIONS: Record<string, string[]> = {
  traditional: ['Invocation', 'Confession', 'Absolution', 'Entrance Hymn', 'Kyrie', 'Prayer of the Day', 'Scripture Readings',
    'Hymn of Preparation', 'Sermon', 'Hymn of Response', 'Affirmation of Faith', 'Prayer of Intercession', 'Sharing of Peace',
    'Offertory', 'Holy Communion', 'Post-Communion', 'Benediction', 'Announcements', 'Dismissal Hymn'],
  contemporary: ['Invocation', 'Confession', 'Absolution', 'Praise & Worship', 'Prayer of the Day', 'Scripture Readings',
    'Song of Preparation', 'Sermon', 'Song of Response', 'Affirmation of Faith', 'Sharing of Peace', 'Offertory',
    'Prayer of Intercession', "LORD's Prayer", 'Benediction', 'Announcements', 'Dismissal Song'],
  special: ['Scripture Readings'],
};
// The order's sections from what is stored: its layout, else its type's
// template (Index.html's _woSectionsOf).
export function sectionsOf(o: OrderRow): { id: string; title: string }[] {
  const tidy = (t: unknown) => plain(t).replace(/^\d+\.\s*/, '');
  const lay = o.template && Array.isArray(o.template.sectionLayout) ? o.template.sectionLayout : null;
  if (lay && lay.length) {
    return lay.filter(Boolean).map((s: any, i: number) => ({ id: String(s.id || ('wo-section-' + i)), title: tidy(s.title) || 'Section' }));
  }
  const t = TYPE_SECTIONS[String(o.type || 'traditional')] || TYPE_SECTIONS.traditional;
  return t.map((title, i) => ({ id: 'wo-section-' + i, title }));
}
function songSecs(it: ItemRow): string[] {
  return Array.isArray(it.sections) && it.sections.length ? it.sections.map(String) : (it.section_id ? [String(it.section_id)] : []);
}
// A medley's songs together, where the first of them stands (gotcha 42),
// read from the template's medleys: [{ id, songs: [entry ids] }].
function withMedleys<T extends { id: string }>(list: T[], medleys: any): { it: T; medley: '' | 'start' | 'in' }[] {
  const ofId: Record<string, number> = {};
  (Array.isArray(medleys) ? medleys : []).forEach((md: any, k: number) => {
    const ids = (md && Array.isArray(md.songs) ? md.songs : []).filter((id: string) => list.some((x) => x.id === id));
    if (ids.length >= 2) ids.forEach((id: string) => { if (!(id in ofId)) ofId[id] = k; });
  });
  const out: { it: T; medley: '' | 'start' | 'in' }[] = [], placed: Record<string, boolean> = {};
  list.forEach((x) => {
    if (placed[x.id]) return;
    if (!(x.id in ofId)) { out.push({ it: x, medley: '' }); placed[x.id] = true; return; }
    const group = list.filter((y) => ofId[y.id] === ofId[x.id]);
    group.forEach((y, j) => { out.push({ it: y, medley: j ? 'in' : 'start' }); placed[y.id] = true; });
  });
  return out;
}
const READING_RANK = (sub: string): number => {
  const s = sub.toLowerCase();
  if (/first|1st|old testament/.test(s)) return 0;
  if (/psalm/.test(s)) return 1;
  if (/second|2nd|epistle/.test(s)) return 2;
  if (/gospel/.test(s)) return 3;
  return -1;
};
// What the overview says for a reading: what it is and the reference
// ("Gospel: John 1:1-5,9-14"), as the Liturgy Book's _lbdOvLabel has it.
export function readingLabel(sub: string, title: string): string {
  const k = plain(sub).replace(/^(gospel|psalm)\s+reading$/i, (m, w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()) || 'Reading';
  const t = plain(title);
  if (t && t.toLowerCase().indexOf(k.toLowerCase()) < 0) return k + ': ' + t;
  return t || k;
}
function partLabel(it: ItemRow): string {
  const t = plain(it.title);
  switch (it.item_type) {
    case 'scripture': return readingLabel(String(it.sub || ''), t);
    case 'liturgy': {
      const ty = String(it.ctype || '');
      return t || (ty === 'prayer' ? 'Prayer' : ty === 'creed' ? 'Creed' : 'Liturgy');
    }
    // A text part has no name: its first line says what it is.
    case 'content': return clip(String(it.ctext || '').split('\n').map((l) => l.trim()).filter(Boolean)[0] || '', 70) || 'Text';
    case 'slides': return t || 'Slides';
    case 'video': return t || 'Video';
    default: return t || 'Part';
  }
}

// ---------------------------------------------------------------- the liturgy
export type LiturgyModel = {
  kind: 'liturgy'; view: 'builder' | 'liturgy';
  service: string; date: string; occasion: string; color: string;
  sections: { num: number; title: string; parts: string[] }[];
  songs: number; readings: string[];
};
export function liturgyModel(o: OrderRow, items: ItemRow[], lit: { day: string; color: string } | null, view: 'builder' | 'liturgy', now?: Date): LiturgyModel {
  const tpl = o.template || {};
  const list = (items || []).filter(Boolean).slice().sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  const songs = list.filter((it) => it.item_type === 'song');
  const others = list.filter((it) => it.item_type !== 'song' && it.item_type !== 'blank');
  const day = serviceDay(o, now);
  const byDate = dayByDate(day);
  const occasion = plain(o.occasion) || (lit && lit.day) || (byDate ? byDate.day : '');
  const color = (lit && lit.color) || (byDate ? byDate.color : '');
  const sections = sectionsOf(o).map((sec, i) => {
    const secSongs = songs.filter((s) => songSecs(s).indexOf(sec.id) !== -1);
    const parts = withMedleys(secSongs, tpl.medleys).map((u) => plain(u.it.title) || 'Song');
    const mine = others.filter((it) => String(it.section_id || '') === sec.id);
    const reads = mine.filter((it) => it.item_type === 'scripture' && READING_RANK(String(it.sub || '')) >= 0)
      .sort((a, b) => READING_RANK(String(a.sub || '')) - READING_RANK(String(b.sub || '')));
    reads.concat(mine.filter((it) => reads.indexOf(it) < 0)).forEach((it) => {
      if (it.item_type === 'content' && !String(it.ctext || '').trim()) return;
      parts.push(partLabel(it));
    });
    return { num: i + 1, title: sec.title, parts };
  });
  return {
    kind: 'liturgy', view,
    service: plain(o.title) || 'Order of Worship',
    date: longDate(day), occasion, color,
    sections,
    songs: songs.length,
    readings: others.filter((it) => it.item_type === 'scripture').map((it) => readingLabel(String(it.sub || ''), String(it.title || ''))),
  };
}
export function liturgyMeta(m: LiturgyModel): { title: string; description: string; alt: string } {
  const where = m.view === 'builder' ? 'Liturgy Builder' : 'Liturgy Book';
  const head = [m.date, m.occasion].filter(Boolean).join(' · ');
  const counts = [m.sections.length + (m.sections.length === 1 ? ' section' : ' sections'),
    m.songs ? m.songs + (m.songs === 1 ? ' song' : ' songs') : '',
    m.readings.length ? m.readings.slice(0, 2).join('; ') : ''].filter(Boolean).join(', ');
  return {
    title: m.service + ' · Order of Worship',
    description: clip([head, counts].filter(Boolean).join(' — ') + '. Opens in the ' + where + '.', 200),
    alt: 'The order of worship for ' + m.service + (head ? ', ' + head : '') + ': ' +
      m.sections.slice(0, 12).map((s) => s.num + '. ' + s.title).join(', '),
  };
}

// ---------------------------------------------------------------- the songbook
export type SongbookModel = {
  kind: 'songbook'; standalone: boolean;
  title: string; sub: string;
  songs: { title: string; key: string; section: string; medley: '' | 'start' | 'in'; focus: boolean }[];
  focus: string;
  // The song the picture opens at (the one the link names, else the first
  // sung), with its first lines: null when its words were not read, or hold
  // no line to show.
  opening: Opening | null;
};

// ---------------------------------------------------------------- the opening song
// The songbook's picture opens at a song as the Songbook shows it: its words
// with the chords over them, in the key it is sung in.
export type Pair = { chords: string; words: string };
export type Opening = { num: number; title: string; key: string; blocks: { section: string; pairs: Pair[] }[] };
// Index.html's CHORD_TOKEN_RE, held to one rule stricter than the app's
// isChordLineGlobal: a line is chords only when every token on it is one, so
// a line of words is never taken for chords ("Am I not", "I Am").
const CHORD_RE = /^[A-G][#b]?(?:(?:m(?:aj|in|M)?|M(?:aj)?|dim|aug|sus|add|dom|no|alt)(?:[0-9]{0,2})?|[0-9]{1,2})?(?:[#b][0-9]{0,2})?(?:sus[24]?)?(?:\/[A-G][#b]?(?:m(?:aj)?)?[0-9]{0,2})?$/;
// What a chord line carries that is not a chord: bars, dashes, repeats, N.C.
const NOT_A_CHORD = /^(?:[|\-–—/().:%~*]+|\(?x?\d+x?\)?|N\.?C\.?)$/i;
export function isChordLine(line: string): boolean {
  const toks = String(line || '').replace(/♯/g, '#').replace(/♭/g, 'b').trim().split(/\s+/)
    .filter((x) => x && !NOT_A_CHORD.test(x));
  return toks.length > 0 && toks.every((x) => CHORD_RE.test(x.replace(/^\(/, '').replace(/\)$/, '')));
}
// A chord line moved by the copy's steps, each chord where it stood (or just
// past the one before, if that one grew): its column is what places it over
// its word (gotcha 38).
export function moveChordLine(line: string, steps: unknown): string {
  const n = parseInt(String(steps == null ? '' : steps), 10) || 0;
  if (!n) return line;
  let out = '';
  line.replace(/\S+/g, (tok: string, at: number) => {
    const t = NOT_A_CHORD.test(tok) ? tok
      : tok.replace(/^(\(?)([A-G][#b♯♭]?)/, (x: string, p: string, r: string) => p + sungKey(r, n))
        .replace(/\/([A-G][#b♯♭]?)/, (x: string, r: string) => '/' + sungKey(r, n));
    out = out.padEnd(Math.max(at, out.length ? out.length + 1 : 0), ' ') + t;
    return tok;
  });
  return out;
}
// A section's name on a line of its own: "[Verse 1]", or written bare as
// older songs have it ("Verse 1:", "CHORUS").
const SECTION_LINE = /^(?:verse|chorus|refrain|bridge|pre-?chorus|intro|outro|tag|ending|interlude|coda|instrumental|vamp|hook)(?:\s*\d+)?\s*[:.]?$/i;
// The first lines of a song's words: stanza by stanza, each a chord line
// over a line of words, up to max lines of words in all. A section with no
// words (an intro's chords) is passed over; so is a line with no letters.
// The indent every line shares is taken off.
export function openingLines(words: string, steps: unknown, max: number): { section: string; pairs: Pair[] }[] {
  const blocks: { section: string; pairs: Pair[] }[] = [];
  let section = '', pend: string | null = null, cur: { section: string; pairs: Pair[] } | null = null, count = 0;
  const lines = String(words || '').replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length && count < max; i++) {
    const line = lines[i].replace(/\t/g, '    ').replace(/\s+$/, ''), t = line.trim();
    if (!t) { cur = null; pend = null; continue; }
    const h = /^\[([^\[\]]+)\]$/.exec(t);
    if (h || SECTION_LINE.test(t)) { section = plain(h ? h[1] : t.replace(/\s*[:.]$/, '')); cur = null; pend = null; continue; }
    if (!/[A-Za-z]/.test(t)) continue;
    // The sharp and flat signs as # and b: one column each, as the signs
    // were, and in the mono face the picture sets chords in.
    if (isChordLine(t)) { pend = moveChordLine(line.replace(/♯/g, '#').replace(/♭/g, 'b'), steps); continue; }
    if (!cur) { cur = { section, pairs: [] }; blocks.push(cur); section = ''; }
    cur.pairs.push({ chords: pend || '', words: line });
    pend = null;
    count++;
  }
  let indent = Infinity;
  blocks.forEach((b) => b.pairs.forEach((p) => [p.chords, p.words].forEach((l) => {
    if (l.trim()) indent = Math.min(indent, (/^ */.exec(l) || [''])[0].length);
  })));
  if (indent > 0 && indent < Infinity) {
    blocks.forEach((b) => b.pairs.forEach((p) => { p.chords = p.chords.slice(indent); p.words = p.words.slice(indent); }));
  }
  return blocks;
}
function openingOf(num: number, title: string, key: string, words: string, steps: unknown): Opening | null {
  const blocks = openingLines(words, steps, 16);
  return blocks.length ? { num, title, key, blocks } : null;
}
// A copy's words as the Songbook takes them (Index.html's _absorbOrderItem):
// its own, else the words it was added with, else the song library's.
export type WordsRow = { custom?: string | null; master?: string | null; cmaster?: string | null; clyrics?: string | null };
export const WORDS_SELECT = 'custom:customizations->>customLyrics,master:customizations->>masterLyrics,' +
  'cmaster:content->>masterLyrics,clyrics:content->>lyrics';
export function copyWords(row: WordsRow | null | undefined, libLyrics: string | null | undefined): string {
  const r = row || {};
  return String(r.custom || r.master || r.cmaster || r.clyrics || libLyrics || '');
}
function libOf(lib: LibSong[]): Record<string, LibSong> {
  const o: Record<string, LibSong> = {};
  (lib || []).forEach((s) => { if (s && s.id) o[String(s.id)] = s; });
  return o;
}
// A service's songbook: its songs as the service runs, each under the
// section it is first sung in, a medley together, in the key it is sung in
// (Index.html's _sbmSongs and _sbSungKey). A song in no section waits at the
// end, "Not decided yet" (gotcha 130).
function sungSongs(o: OrderRow, items: ItemRow[]) {
  const list = sectionsOf(o), pos: Record<string, number> = {};
  list.forEach((s, i) => { pos[s.id] = i; });
  const songs = (items || []).filter((it) => it && it.item_type === 'song')
    .map((it, i) => {
      let at = Infinity;
      songSecs(it).forEach((id) => { if (id in pos && pos[id] < at) at = pos[id]; });
      return { it, at, i, so: Number(it.sort_order) || 0 };
    })
    .sort((a, b) => (a.at !== b.at ? (a.at < b.at ? -1 : 1) : (a.so !== b.so ? a.so - b.so : a.i - b.i)));
  return { list, rows: withMedleys(songs.map((x) => Object.assign({ id: String(x.it.id) }, x)), (o.template || {}).medleys) };
}
// The copy a service's songbook picture opens at: the one the link names,
// else the first sung.
export function openingItem(o: OrderRow, items: ItemRow[], focusId: string): ItemRow | null {
  const rows = sungSongs(o, items).rows;
  const u = (focusId && rows.filter((r) => String(r.it.it.id) === focusId)[0]) || rows[0];
  return u ? u.it.it : null;
}
// words: the opening song's (copyWords), when they were read.
export function songbookFromOrder(o: OrderRow, items: ItemRow[], lib: LibSong[], lit: { day: string; color: string } | null, focusId: string, now?: Date, words?: string): SongbookModel {
  const L = libOf(lib), sung = sungSongs(o, items), list = sung.list;
  const day = serviceDay(o, now), byDate = dayByDate(day);
  const occasion = plain(o.occasion) || (lit && lit.day) || (byDate ? byDate.day : '');
  const rows = sung.rows.map((u) => {
    const it = u.it.it, lb = L[String(it.source_id || '')];
    return {
      title: plain(it.title) || plain(lb && lb.title) || 'Untitled',
      key: sungKey(String((lb && lb.key) || ''), it.steps),
      // A section named with a colon after it ("Preparatory Hymn:") reads
      // as a label under the song without it.
      section: isFinite(u.it.at) ? list[u.it.at].title.replace(/\s*[:：]\s*$/, '') : 'Not decided yet',
      medley: u.medley, focus: !!focusId && String(it.id) === focusId,
    };
  });
  const f = rows.filter((r) => r.focus)[0];
  const at = f ? rows.indexOf(f) : 0;
  return {
    kind: 'songbook', standalone: false,
    title: plain(o.title) || 'Songbook',
    sub: [longDate(day), occasion].filter(Boolean).join(' · '),
    songs: rows, focus: f ? f.title : '',
    opening: rows[at] && words ? openingOf(at + 1, rows[at].title, rows[at].key, words, sung.rows[at].it.it.steps) : null,
  };
}
// A standalone songbook: its songs in the book's order, each in the key its
// saved item moved it to. An entry's id is sbsong_<song>_<n> (gotcha 20).
// The song a standalone book's picture opens at: its index in song_ids.
export function openingIndex(b: BookRow, focusId: string): number {
  const ids = Array.isArray(b.song_ids) ? b.song_ids : [];
  const fm = /^sbsong_(.+)_(\d+)$/.exec(String(focusId || ''));
  const n = fm ? +fm[2] : -1;
  return fm && String(ids[n]) === fm[1] ? n : (ids.length ? 0 : -1);
}
// words: the opening song's, from the song library (a standalone book's own
// copies are not read for the picture).
export function songbookFromBook(b: BookRow, lib: LibSong[], focusId: string, words?: string): SongbookModel {
  const L = libOf(lib);
  const saved = Array.isArray(b.items) ? b.items : [];
  const fm = /^sbsong_(.+)_(\d+)$/.exec(String(focusId || ''));
  const steps: unknown[] = [];
  const rows = (Array.isArray(b.song_ids) ? b.song_ids : []).map((sid, n) => {
    const lb = L[String(sid)];
    const it = saved.filter((x: any) => x && x.songId === sid)[0] || {};
    steps.push(it.transposeSteps);
    return {
      title: plain(lb && lb.title) || plain(it.title) || 'A song removed from the song library',
      key: sungKey(String((lb && lb.key) || ''), it.transposeSteps),
      section: '', medley: '' as const,
      focus: !!fm && fm[1] === String(sid) && +fm[2] === n,
    };
  });
  const f = rows.filter((r) => r.focus)[0];
  const at = openingIndex(b, focusId);
  return {
    kind: 'songbook', standalone: true, title: plain(b.name) || 'Songbook', sub: '', songs: rows, focus: f ? f.title : '',
    opening: at >= 0 && rows[at] && words ? openingOf(at + 1, rows[at].title, rows[at].key, words, steps[at]) : null,
  };
}
export function songbookMeta(m: SongbookModel): { title: string; description: string; alt: string } {
  const n = m.songs.length;
  const list = m.songs.slice(0, 6).map((s) => s.title + (s.key ? ' (' + s.key + ')' : '')).join(', ');
  return {
    title: (m.focus ? m.focus + ' · ' : '') + 'Songbook: ' + m.title,
    description: clip((m.sub ? m.sub + ' — ' : '') + n + (n === 1 ? ' song' : ' songs') + ' with their keys and chords' +
      (list ? ': ' + list + (n > 6 ? '…' : '') : '') + '.', 200),
    alt: 'The songbook ' + m.title + ', ' + n + (n === 1 ? ' song' : ' songs') + ' in the order they are sung, each with its key' + (list ? ': ' + list : ''),
  };
}

export function appMeta(): { title: string; description: string; alt: string } {
  return {
    title: 'LHC Worship Prep',
    description: 'Luther House Chapel: songs and songbooks, the worship roster, orders of worship and the liturgy library.',
    alt: 'LHC Worship Prep, Luther House Chapel',
  };
}
// What the tags say before anything is read (a person's browser, or a
// fetcher that did not say who it was): the picture still reads for itself.
export function unreadMeta(t: Target): { title: string; description: string; alt: string } {
  if (t.kind === 'liturgy') return { title: 'Order of Worship · ' + SITE_NAME, description: 'Open the order of worship in the ' + (t.view === 'builder' ? 'Liturgy Builder' : 'Liturgy Book') + '.', alt: 'An order of worship' };
  if (t.kind === 'songbook') return { title: 'Songbook · ' + SITE_NAME, description: 'Every song in the order it is sung, with its key and chords.', alt: 'A songbook' };
  return appMeta();
}

// ---------------------------------------------------------------- reading
// A PostgREST GET. The anon key is the one in the page: read-only, and
// enough, since every row here is the app's to show.
export type Rest = (path: string) => Promise<any[]>;
export function supabaseRest(url: string, key: string, timeoutMs: number, f: typeof fetch = fetch): Rest {
  return async (p: string) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await f(url.replace(/\/+$/, '') + '/rest/v1/' + p, {
        headers: { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' },
        signal: ctl.signal,
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('supabase ' + res.status);
      const j = await res.json();
      return Array.isArray(j) ? j : [];
    } finally { clearTimeout(timer); }
  };
}
const enc = encodeURIComponent;
const inList = (ids: string[]) => 'in.(' + ids.map((id) => '"' + String(id).replace(/["\\]/g, '') + '"').join(',') + ')';

async function litFor(rest: Rest, o: OrderRow, now?: Date): Promise<{ day: string; color: string } | null> {
  const t = serviceDay(o, now);
  if (!t) return null;
  try {
    const rows = await rest('roster?select=value&role_id=eq.liturgical&service_date=eq.' + enc(rosterKey(t)) + '&year=eq.' + t.y + '&limit=1');
    return rows[0] ? litCell(rows[0].value) : null;
  } catch (e) { return null; }
}
async function libFor(rest: Rest, ids: string[]): Promise<LibSong[]> {
  const u = Array.from(new Set(ids.filter((id) => ID_RE.test(String(id))))).slice(0, 150);
  if (!u.length) return [];
  try { return await rest('songs?select=id,title,key&id=' + enc(inList(u))); } catch (e) { return []; }
}
// The opening song's words: the copy's own (an order's songbook) and the
// song library's, read beside the keys, in the same round. Words that cannot
// be read are none: the picture shows the songs without them.
async function wordsFor(rest: Rest, orderId: string, itemId: string, songId: string): Promise<string> {
  const copy = orderId && ID_RE.test(itemId)
    ? rest('order_items?select=' + WORDS_SELECT + '&order_id=eq.' + enc(orderId) + '&id=eq.' + enc(itemId) + '&limit=1').catch(() => [])
    : Promise.resolve([]);
  const libw = ID_RE.test(songId)
    ? rest('songs?select=lyrics&id=eq.' + enc(songId) + '&limit=1').catch(() => [])
    : Promise.resolve([]);
  const [c, l] = await Promise.all([copy, libw]);
  return copyWords(c[0] as WordsRow, l[0] && l[0].lyrics);
}

export type Loaded =
  | { kind: 'liturgy'; model: LiturgyModel; version: string }
  | { kind: 'songbook'; model: SongbookModel; version: string }
  | null;
// Reads what a link names. Null when it cannot be read -- no such order, the
// database not answering, a link that names nothing: the caller draws the
// app's own card then. Only the order or the book must be read; the
// roster's day and the library's keys are extras that may fail alone.
// lite: for the page's tags alone, one round to the database where it can
// be -- the roster only when the order names no day of its own, never the
// library's keys (the picture shows them). The function runs in the US and
// the database does not: each round is about 0.6 s, measured 2026-12-11.
export async function loadTarget(rest: Rest, t: Target, now?: Date, opts: { lite?: boolean } = {}): Promise<Loaded> {
  if (t.kind === 'app') return null;
  try {
    if (t.kind === 'liturgy' || (t.kind === 'songbook' && t.book === 'order')) {
      const [orders, items] = await Promise.all([
        rest('orders?select=*&id=eq.' + enc(t.id) + '&limit=1'),
        rest('order_items?select=' + ITEM_SELECT + '&order_id=eq.' + enc(t.id) + '&order=sort_order.asc'),
      ]);
      const o = orders[0] as OrderRow | undefined;
      if (!o) return null;
      // The library's keys only for a songbook's picture: the liturgy's
      // overview names songs alone.
      const songIds = t.kind === 'songbook' && !opts.lite ? (items as ItemRow[]).filter((it) => it.item_type === 'song').map((it) => String(it.source_id || '')).filter(Boolean) : [];
      const needDay = !opts.lite || !plain(o.occasion);
      // The picture opens at a song with its words; the page's tags do not.
      const first = t.kind === 'songbook' && !opts.lite ? openingItem(o, items as ItemRow[], t.song) : null;
      const [lit, lib, words] = await Promise.all([needDay ? litFor(rest, o, now) : Promise.resolve(null), libFor(rest, songIds),
        first ? wordsFor(rest, o.id, String(first.id), String(first.source_id || '')) : Promise.resolve('')]);
      const version = String(Date.parse(String(o.last_edited || '')) || '');
      if (t.kind === 'liturgy') return { kind: 'liturgy', model: liturgyModel(o, items as ItemRow[], lit, t.view, now), version };
      return { kind: 'songbook', model: songbookFromOrder(o, items as ItemRow[], lib, lit, t.song, now, words), version };
    }
    const books = await rest('songbooks?select=id,name,song_ids,items,created_date&id=eq.' + enc(t.id) + '&limit=1');
    const b = books[0] as BookRow | undefined;
    if (!b) return null;
    // A standalone book's song names are the library's: read even when lite.
    const at = opts.lite ? -1 : openingIndex(b, t.song);
    const [lib, words] = await Promise.all([libFor(rest, (b.song_ids || []).map(String)),
      at >= 0 ? wordsFor(rest, '', '', String((b.song_ids || [])[at])) : Promise.resolve('')]);
    const sig = (b.song_ids || []).join(',') + '|' + (b.items || []).map((x: any) => (x && x.songId) + ':' + (x && x.transposeSteps)).join(',');
    let h = 0;
    for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    return { kind: 'songbook', model: songbookFromBook(b, lib, t.song, words), version: (h >>> 0).toString(36) };
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------- the page
// The database the page reads, with the key the page carries: public, and
// read-only for what is read here. The project's own settings win.
export const PAGE_SUPABASE_URL = 'https://jypzhumcdifxnazexdcu.supabase.co';
export const PAGE_SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp5cHpodW1jZGlmeG5hemV4ZGN1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc2OTA0MjQsImV4cCI6MjA4MzI2NjQyNH0.s3QxdQGmmEo44zlwdWsSQjjb1kkFQY2y_dVmNHM5_Sg';
export function supabaseConfig(env: { [k: string]: string | undefined }): { url: string; key: string } {
  return { url: env.NEXT_PUBLIC_SUPABASE_URL || PAGE_SUPABASE_URL, key: env.NEXT_PUBLIC_SUPABASE_ANON_KEY || PAGE_SUPABASE_ANON };
}

// The link as it is shared: without what only a preview deployment's test
// needs (its bypass, the shape asked for).
export function shareUrl(href: string): string {
  const u = new URL(href);
  ['x-vercel-protection-bypass', 'x-vercel-set-bypass-cookie', 'ogshape', 'full'].forEach((k) => u.searchParams.delete(k));
  return u.toString();
}

// The tags for one request. loaded is what was read for a preview fetcher;
// null for anybody else, or when nothing could be read -- the picture then
// reads for itself, and draws the app's own card if it cannot either.
export function pageMeta(i: { origin: string; href: string; target: Target; loaded: Loaded; shape: Shape; bypass?: string; playlistName?: string }): { tags: string; title?: string; ogTitle: string } {
  const [width, height] = SIZES[i.shape];
  let m: { title: string; description: string; alt: string };
  let title: string | undefined;
  if (i.loaded && i.loaded.kind === 'liturgy') m = liturgyMeta(i.loaded.model);
  else if (i.loaded && i.loaded.kind === 'songbook') m = songbookMeta(i.loaded.model);
  else if (i.target.kind === 'app' && i.playlistName) {
    // A playlist's link (?name=): the tab and the preview say its name, as
    // they always have.
    m = { title: 'LHC Worship Prep — ' + plain(i.playlistName), description: 'Open to play this worship playlist in LHC Worship Prep.', alt: 'A worship playlist' };
    title = m.title;
  } else m = unreadMeta(i.target);
  const image = imageUrl(i.origin, i.target, { v: i.loaded ? i.loaded.version : '', shape: i.shape, bypass: i.bypass });
  return { tags: metaTags({ title: m.title, description: m.description, alt: m.alt, url: shareUrl(i.href), image, width, height }), title, ogTitle: m.title };
}

// A promise, or the fallback once ms have gone -- with its timer cleared,
// so nothing is left running after the answer.
export function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: any;
  return Promise.race([p, new Promise<T>((r) => { timer = setTimeout(() => r(fallback), ms); })])
    .finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------- room
// Satori draws what it is given and cannot say what did not fit, so how many
// rows a card has room for is worked out here, from how wide each column is
// and how wide the face's letters are on average (a little wide, so a row is
// never cut by the page's edge). The page also hides its overflow.
export function linesFor(text: string, widthPx: number, fontPx: number, em: number): number {
  const perLine = Math.max(4, Math.floor(widthPx / (fontPx * em)));
  const words = plain(text).split(' ').filter(Boolean);
  let lines = 1, used = 0;
  words.forEach((w) => {
    const len = w.length;
    if (!used) { used = len; lines += Math.floor((len - 1) / perLine); used = ((len - 1) % perLine) + 1; return; }
    if (used + 1 + len <= perLine) used += 1 + len;
    else { lines++; used = Math.min(len, perLine); }
  });
  return lines;
}
// How many of the rows fit in the height, when a last line saying how many
// more there are must fit too if any are left out.
export function rowsThatFit(heights: number[], room: number, moreLine: number): number {
  const total = heights.reduce((a, b) => a + b, 0);
  if (total <= room) return heights.length;
  let used = moreLine, n = 0;
  while (n < heights.length && used + heights[n] <= room) { used += heights[n]; n++; }
  return n;
}

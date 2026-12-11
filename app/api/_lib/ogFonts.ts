// The faces the link-preview pictures are set in (gotcha 147), read from
// Google Fonts as TrueType -- Satori reads TrueType, OpenType and WOFF, not
// the WOFF2 a browser is given, so the request names an old Safari, which
// Google answers with TrueType (next/og asks the same way for its own
// fallbacks). Kept for the life of the server; a face that does not come is
// left out, and Satori sets its words in a face that did, or its own.
//
//   Tinos             the Liturgy Book's Times, metric for metric
//   Lato              the app's own sans
//   Playfair Display  the songbook's title
//   Roboto Mono       chords: the songbook's own chord-grid face

export type FontSpec = { family: string; weight: 400 | 700 | 900; style: 'normal' | 'italic' };
export const FONT_SPECS: FontSpec[] = [
  { family: 'Tinos', weight: 400, style: 'normal' },
  { family: 'Tinos', weight: 700, style: 'normal' },
  { family: 'Tinos', weight: 400, style: 'italic' },
  { family: 'Lato', weight: 400, style: 'normal' },
  { family: 'Lato', weight: 400, style: 'italic' },
  { family: 'Lato', weight: 700, style: 'normal' },
  { family: 'Lato', weight: 900, style: 'normal' },
  { family: 'Playfair Display', weight: 700, style: 'normal' },
  { family: 'Roboto Mono', weight: 700, style: 'normal' },
];

const OLD_SAFARI = 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1';

export function cssUrl(s: FontSpec): string {
  const fam = s.family.replace(/ /g, '+');
  return 'https://fonts.googleapis.com/css2?family=' + fam + ':ital,wght@' + (s.style === 'italic' ? 1 : 0) + ',' + s.weight + '&display=swap';
}
// The face's address in Google's CSS: TrueType or OpenType only.
export function fontUrlIn(css: string): string {
  const m = String(css || '').match(/src:\s*url\(([^)]+)\)\s*format\(['"](truetype|opentype)['"]\)/);
  return m ? m[1].replace(/^['"]|['"]$/g, '') : '';
}

async function timed(f: typeof fetch, url: string, init: any, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await f(url, Object.assign({}, init, { signal: ctl.signal })); } finally { clearTimeout(t); }
}

const cache = new Map<string, Promise<ArrayBuffer | null>>();
function one(s: FontSpec, f: typeof fetch): Promise<ArrayBuffer | null> {
  const key = s.family + '|' + s.weight + '|' + s.style;
  const had = cache.get(key);
  if (had) return had;
  const p = (async () => {
    try {
      const css = await (await timed(f, cssUrl(s), { headers: { 'User-Agent': OLD_SAFARI } }, 4000)).text();
      const url = fontUrlIn(css);
      if (!url) return null;
      const res = await timed(f, url, {}, 6000);
      return res.ok ? await res.arrayBuffer() : null;
    } catch (e) {
      return null;
    }
  })();
  cache.set(key, p);
  // A face that did not come is asked for again next time.
  p.then((d) => { if (!d) cache.delete(key); });
  return p;
}

export async function previewFonts(f: typeof fetch = fetch): Promise<{ name: string; data: ArrayBuffer; weight: 400 | 700 | 900; style: 'normal' | 'italic' }[]> {
  const got = await Promise.all(FONT_SPECS.map((s) => one(s, f)));
  const out: { name: string; data: ArrayBuffer; weight: 400 | 700 | 900; style: 'normal' | 'italic' }[] = [];
  got.forEach((d, i) => { if (d) out.push({ name: FONT_SPECS[i].family, data: d, weight: FONT_SPECS[i].weight, style: FONT_SPECS[i].style }); });
  return out;
}

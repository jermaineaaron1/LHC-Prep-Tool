import { NextRequest } from 'next/server';
import { ImageResponse } from 'next/og';
import {
  linkTarget, loadTarget, shapeOf, SIZES, supabaseRest, supabaseConfig,
} from '../_lib/linkPreview';
import { liturgyCard, songbookCard, appCard, tracksCard } from '../_lib/previewCards';
import { parseTr, loadTracks } from '../_lib/trackLinks';
import { previewFonts } from '../_lib/ogFonts';

// The picture a shared liturgy or songbook link shows in WhatsApp and the
// like (gotcha 148): app/route.ts names it in the page's og:image. It reads
// the same names the link carries (?order=&view=, ?sb=, &sbSong=) and draws
// the card with next/og -- Satori, no browser, nothing of the church's PDF
// quota. A link that cannot be read draws the app's own card.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The Luther rose, from the app's own public folder. A preview deployment
// is behind Vercel's protection: the bypass the picture was asked with is
// handed on. No rose is no rose; the card is drawn without it.
let roseCache: string | null = null;
async function rose(origin: string, bypass: string): Promise<string | undefined> {
  if (roseCache) return roseCache;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3000);
  try {
    const res = await fetch(origin + '/lhc-luther-rose.png', {
      headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {}, signal: ctl.signal,
    });
    if (!res.ok || !/image\//.test(res.headers.get('content-type') || '')) return undefined;
    roseCache = 'data:image/png;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64');
    return roseCache;
  } catch (e) {
    return undefined;
  } finally { clearTimeout(t); }
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const target = linkTarget(q);
  const shape = shapeOf(q.get('shape'));
  const [width, height] = SIZES[shape];
  const bypass = q.get('x-vercel-protection-bypass') || '';
  const cfg = supabaseConfig(process.env);

  // A practice track's link (?tr=, gotcha 166) draws its tracks.
  const tr = parseTr(q.get('tr'));
  const [loaded, tracks, roseSrc, fonts] = await Promise.all([
    tr ? Promise.resolve(null) : loadTarget(supabaseRest(cfg.url, cfg.key, 6000), target),
    tr ? loadTracks(supabaseRest(cfg.url, cfg.key, 6000), tr) : Promise.resolve(null),
    rose(url.origin, bypass),
    previewFonts(),
  ]);

  const card = tracks ? tracksCard(tracks.model, width, height, { rose: roseSrc })
    : loaded && loaded.kind === 'liturgy' ? liturgyCard(loaded.model, width, height, { rose: roseSrc })
    : loaded && loaded.kind === 'songbook' ? songbookCard(loaded.model, width, height, { rose: roseSrc })
    : appCard(width, height, { rose: roseSrc, target });

  // A picture for a version of the order (v) is that picture for good; one
  // asked for without it, or one that could not be read, is asked again soon.
  const cache = (tr ? !tracks : !loaded && target.kind !== 'app') ? 'public, max-age=60, s-maxage=60'
    : q.get('v') ? 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
    : 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400';

  return new ImageResponse(card as any, {
    width, height,
    fonts: fonts.length ? fonts : undefined,
    headers: { 'Cache-Control': cache },
  });
}

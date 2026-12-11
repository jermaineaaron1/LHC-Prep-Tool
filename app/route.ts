import { NextResponse, NextRequest } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import {
  linkTarget, isPreviewFetcher, loadTarget, supabaseRest, supabaseConfig,
  pageMeta, injectMeta, shapeOf, DEFAULT_SHAPE, Loaded,
} from './api/_lib/linkPreview';

// Serve the LHC Worship Prep single-page app at the root, with the Open
// Graph tags a shared link's preview is made from (gotcha 147). WhatsApp and
// the rest read them from this HTML and run no script.
//
//   ?order=<id>&view=builder|liturgy   a tall picture of the liturgy
//   ?sb=..., &sbSong=, view=songs      a picture of the songbook
//   ?name= (a playlist)                its name, as before
//   anything else                      the app's own card
//
// Only a preview fetcher waits for the database (the service's name and day
// in og:title); a person opening the link gets the page at once, with tags
// that need no read -- the picture reads for itself.
export async function GET(request: NextRequest) {
  const { searchParams, origin, href } = new URL(request.url);

  // Redirect legacy ?action=calendar links to the proper API route
  if (searchParams.get('action') === 'calendar') {
    const name = searchParams.get('name') || '';
    return NextResponse.redirect(`${origin}/api/calendar?name=${encodeURIComponent(name)}`);
  }

  const target = linkTarget(searchParams);
  // A preview deployment may be asked for another shape, to see what an app
  // makes of it; the live site always gives its one.
  const shape = process.env.VERCEL_ENV === 'production' ? DEFAULT_SHAPE : shapeOf(searchParams.get('ogshape'));
  const bypass = searchParams.get('x-vercel-protection-bypass') || '';

  const htmlRead = readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8');
  let loaded: Loaded = null;
  if (target.kind !== 'app' && isPreviewFetcher(request.headers.get('user-agent'))) {
    const cfg = supabaseConfig(process.env);
    loaded = await Promise.race([
      loadTarget(supabaseRest(cfg.url, cfg.key, 2500), target),
      new Promise<Loaded>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  }

  const meta = pageMeta({ origin, href, target, loaded, shape, bypass, playlistName: searchParams.get('name') || '' });
  const html = injectMeta(await htmlRead, meta.tags, meta.title);

  return new NextResponse(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

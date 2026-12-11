import { NextResponse, NextRequest } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import {
  linkTarget, isPreviewFetcher, loadTarget, supabaseRest, supabaseConfig,
  pageMeta, injectMeta, previewDoc, shapeOf, within, Loaded,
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
  // &ogshape= asks for another of the five shapes, to see what an app makes
  // of it (gotcha 147: WhatsApp's own rendering can only be seen on a phone).
  // Anything else is the default.
  const shape = shapeOf(searchParams.get('ogshape'));
  const bypass = searchParams.get('x-vercel-protection-bypass') || '';

  // A preview fetcher gets the tags alone (previewDoc): the app is 9 MB, and
  // WhatsApp fetches it from the sender's phone while they type.
  const fetcher = isPreviewFetcher(request.headers.get('user-agent')) && searchParams.get('full') !== '1';
  let loaded: Loaded = null;
  if (fetcher && target.kind !== 'app') {
    const cfg = supabaseConfig(process.env);
    loaded = await within(loadTarget(supabaseRest(cfg.url, cfg.key, 2500), target, undefined, { lite: true }), 4000, null);
  }
  const meta = pageMeta({ origin, href, target, loaded, shape, bypass, playlistName: searchParams.get('name') || '' });

  if (fetcher) {
    return new NextResponse(previewDoc(meta.tags, meta.ogTitle, href), {
      // Never kept by Vercel's cache: a person asking next must get the app.
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
    });
  }
  const html = injectMeta(await readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8'), meta.tags, meta.title);
  return new NextResponse(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

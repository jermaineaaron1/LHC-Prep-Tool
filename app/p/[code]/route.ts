import { NextRequest } from 'next/server';
import { trackRoute } from '../../api/_lib/trackLinks';

// A practice track's short link (gotcha 166): /p/<book>~<take...>. A person
// is sent on to the songbook; WhatsApp and the like get a picture of the
// tracks. See app/api/_lib/trackLinks.ts.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return trackRoute(req, 'p', code);
}

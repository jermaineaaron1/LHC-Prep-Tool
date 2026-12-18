// GET /api/app-version
//
// The save version of the copy of the app that is live (gotcha 192). A page
// whose own window.LHC_SAVE_VERSION is lower is out of date: it shows the bar
// that asks for a refresh, and refreshes by itself while hidden when nothing
// would be lost. Keep SAVE equal to Index.html's `var SAVE = <n>;` in the
// LHC_Net script -- tools/outdated-copy-harness.js fails when they differ.
// Never cached: the service worker leaves /api/ to the network, and so does
// every cache here.

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAVE = 2;

export async function GET() {
  return NextResponse.json(
    { save: SAVE },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

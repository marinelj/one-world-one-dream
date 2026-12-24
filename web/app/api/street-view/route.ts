import { NextResponse, type NextRequest } from 'next/server';

// May this visitor use Google Street View here, and with which key? js/app.js asks once, when it first needs to know.
//
// GOOGLE_MAPS_KEY is a browser key: Google sees it in every visitor's page, so it is no secret. What protects it is its
// settings in Google Cloud: only our addresses, only 3 Google services, and a daily limit (docs/OWNER-STEPS.md, part L).
//
// Google does not let a site offer its maps in these countries ("Prohibited Territories", read 24 December 2026:
// https://cloud.google.com/maps-platform/terms/maps-prohibited-territories). The list also names three regions of
// Ukraine, which the country code can't tell apart. Everything else on the site works the same without Street View.
const NOT_OFFERED = ['CN', 'CU', 'IR', 'KP', 'SY', 'VN'];

export function GET(request: NextRequest) {
  const country = request.headers.get('cf-ipcountry') || request.headers.get('x-vercel-ip-country') || '';
  const key = NOT_OFFERED.includes(country) ? '' : process.env.GOOGLE_MAPS_KEY || '';
  return NextResponse.json({ key }, { headers: { 'Cache-Control': 'private, no-store' } });
}

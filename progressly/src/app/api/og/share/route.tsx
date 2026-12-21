import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';

function intParam(value: string | null, min: number, max: number): number | null {
  if (value === null || !/^\d{1,5}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

function label(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * "Day 12 - 6h 30m studied" share card (1200x630).
 * Public on purpose (WhatsApp/Facebook crawlers fetch it without a session) and it contains
 * only what is in the URL: day number, minutes and an optional first name. Nothing is read
 * from the database, so it cannot leak anything.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const day = intParam(q.get('d'), 1, 365);
  const minutes = intParam(q.get('m'), 0, 1440) ?? 0;
  // The default font has no Bangla glyphs: only plain Latin names are shown.
  const rawName = (q.get('n') ?? '').trim().slice(0, 24);
  const name = /^[A-Za-z][A-Za-z .'-]*$/.test(rawName) ? rawName : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0E0F13',
          color: '#ECEAE4',
          padding: 72,
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 36, fontWeight: 700 }}>
          <div style={{ width: 20, height: 20, borderRadius: 10, background: '#F5B83D' }} />
          Progressly
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {day !== null && (
            <div style={{ fontSize: 56, fontWeight: 700, color: '#F5B83D', letterSpacing: 2 }}>{`DAY ${day}`}</div>
          )}
          <div style={{ fontSize: 176, fontWeight: 800, lineHeight: 1.05 }}>{label(minutes)}</div>
          <div style={{ fontSize: 48, color: '#9A9AA3' }}>{`studied${name ? ` by ${name}` : ''}`}</div>
        </div>
        <div style={{ display: 'flex', fontSize: 34, color: '#9A9AA3' }}>Study with me. Join my study buddies.</div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' } }
  );
}

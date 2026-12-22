import { NextResponse } from 'next/server';
import { route } from '@/server/route';
import { exportMyData } from '@/server/account';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** "Download my data": a JSON file with everything stored about the signed-in person. */
export const GET = route(async (ctx) => {
  const data = await exportMyData(ctx);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="progressly-data-${ctx.now.toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
});

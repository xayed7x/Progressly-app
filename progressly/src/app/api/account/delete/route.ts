import { route, readJson } from '@/server/route';
import { deleteMyAccount } from '@/server/account';

export const dynamic = 'force-dynamic';

/** Body: { "confirm": "DELETE" }. Deletes the signed-in person's data and login. */
export const POST = route(async (ctx, request) => deleteMyAccount(ctx, await readJson(request)));

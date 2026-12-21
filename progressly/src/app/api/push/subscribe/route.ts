import { route, readJson } from '@/server/route';
import { subscribeDevice, unsubscribeDevice } from '@/server/push';

export const dynamic = 'force-dynamic';

export const POST = route(async (ctx, request) => subscribeDevice(ctx, await readJson(request)));
export const DELETE = route(async (ctx, request) => unsubscribeDevice(ctx, await readJson(request)));

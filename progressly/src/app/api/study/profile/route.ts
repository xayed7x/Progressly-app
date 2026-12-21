import { route, readJson } from '@/server/route';
import { updateProfile } from '@/server/study';

export const dynamic = 'force-dynamic';

export const PUT = route(async (ctx, request) => updateProfile(ctx, await readJson(request)));

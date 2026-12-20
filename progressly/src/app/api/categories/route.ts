import { route, readJson } from '@/server/route';
import { listCategories, createCategory } from '@/server/categories';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => listCategories(ctx));
export const POST = route(async (ctx, request) => createCategory(ctx, await readJson(request)));

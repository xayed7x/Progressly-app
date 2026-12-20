import { route } from '@/server/route';
import { getChatHistory } from '@/server/chat/service';

export const dynamic = 'force-dynamic';

export const GET = route(async (ctx) => getChatHistory(ctx));

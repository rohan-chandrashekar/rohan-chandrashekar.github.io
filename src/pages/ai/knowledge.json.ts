import type { APIRoute } from 'astro';
import { knowledge } from '../../lib/ai/knowledge';

// Built to the static file /ai/knowledge.json. Read by the chat widget (for
// search) and by the chat relay (to build the LLM prompt server-side).
export const GET: APIRoute = () =>
  new Response(JSON.stringify(knowledge), {
    headers: { 'Content-Type': 'application/json' },
  });

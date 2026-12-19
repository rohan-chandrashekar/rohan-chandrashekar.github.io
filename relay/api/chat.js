import { handle } from '../lib/relay.js';

// Vercel Function: POST /api/chat (see ../README.md for setup).
export default {
  fetch(request) {
    return handle(request, process.env);
  },
};

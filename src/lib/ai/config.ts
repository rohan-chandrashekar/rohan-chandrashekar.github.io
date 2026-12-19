// ---------------------------------------------------------------------------
// AI chat configuration.
//
// CHAT_API_URL is the deployed relay (see /relay/README.md), e.g.
//   https://<your-project>.vercel.app/api/chat
// While it's empty, the widget answers from on-site search only (still works).
// It can also be overridden at build time with PUBLIC_CHAT_API_URL.
// ---------------------------------------------------------------------------

const DEFAULT_CHAT_API_URL = 'https://rohan-portfolio-chat.vercel.app/api/chat';

export const CHAT_API_URL: string = import.meta.env.PUBLIC_CHAT_API_URL || DEFAULT_CHAT_API_URL;

export const starterQuestions = [
  'What did Rohan do at HPE?',
  'What are his strongest agentic AI projects?',
  'Tell me about his research and publications',
  'Does he have experience with AI security?',
];

/** Time allowed for the relay to start answering before we fall back to search. */
export const FIRST_TOKEN_TIMEOUT_MS = 20_000;
/** Abort a stream that stalls mid-answer for this long. */
export const STALL_TIMEOUT_MS = 15_000;

# Chat relay ("Ask AI about Rohan")

A small (~350 lines incl. comments), dependency-free [Vercel Function](https://vercel.com/docs/functions) that lets the
static portfolio talk to [Groq](https://console.groq.com)'s free LLM tier without exposing an API key.

```
Browser (GitHub Pages)                 Vercel (free)                      Groq (free)
──────────────────────                 ─────────────                      ───────────
ranks /ai/knowledge.json  ── POST ──►  /api/chat                ──────►  gpt-oss-120b → gpt-oss-20b → qwen
locally, sends question +   {messages,  • origin allowlist                (rotates when a model's
ids of the best passages     chunkIds}  • per-IP rate limit                quota is used up)
                                        • builds the system prompt
           ◄── streamed answer text ──    from the site's knowledge file
```

If the relay is unconfigured, rate-limited, or down, the widget answers from on-site search instead —
visitors never see an error.

## One-time setup (about 10 minutes, no credit card)

**Never paste the API key into chat, code, or a commit.** It only ever goes into Vercel's settings.

1. **Groq API key**
   - Sign up at <https://console.groq.com> (GitHub/Google login is fine).
   - Go to **API Keys → Create API Key**, name it `portfolio-chat`, and copy it.

2. **Deploy the relay on Vercel**
   - Sign up at <https://vercel.com/signup> with your GitHub account (Hobby plan, free).
   - **Add New… → Project → Import** the `rohan-chandrashekar.github.io` repository.
   - **Root Directory → Edit → `relay`**. Framework Preset: **Other**. Leave build settings empty.
   - Open **Environment Variables** and add `GROQ_API_KEY` = *(the key from step 1)*, then **Deploy**.

3. **Connect the site to the relay**
   - Your relay URL is `https://<project-name>.vercel.app/api/chat` (shown on the Vercel project page).
   - Put it in `DEFAULT_CHAT_API_URL` in [`src/lib/ai/config.ts`](../src/lib/ai/config.ts) and deploy the site.

## Optional settings (Vercel → Settings → Environment Variables)

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_MODELS` | `openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b` | Models tried in order; swap if Groq retires one |
| `ALLOWED_ORIGINS` | `https://rohan-chandrashekar.github.io,http://localhost:4321` | Sites allowed to call the relay |
| `KNOWLEDGE_URL` | `https://rohan-chandrashekar.github.io/ai/knowledge.json` | Where the relay reads the knowledge base |

Redeploy after changing a variable.

## Limits & costs

- **Groq free tier:** about 100 requests/day *per model* (≈300/day across the three) and 8K tokens/minute.
  Prompts are kept small (only the most relevant passages are sent) to fit.
- **Vercel Hobby:** 1M function invocations/month. The relay also caps each visitor at 15 questions per 10 minutes.
- Nothing here can bill you: neither account has a payment method attached.

## Keeping it up to date

Nothing to do. The knowledge base is generated from `src/lib/constants/profile.ts` and `activities.ts` on
every site deploy, and the relay re-reads it every 10 minutes.

## Tests

```bash
cd relay && npm test
```

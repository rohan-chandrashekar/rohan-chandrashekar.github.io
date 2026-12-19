import React, { useEffect, useRef, useState } from 'react';
import { CHAT_API_URL, FIRST_TOKEN_TIMEOUT_MS, STALL_TIMEOUT_MS, starterQuestions } from '../lib/ai/config';
import { composeSearchAnswer, loadKnowledge, retrieve, warmSemantic, type Ranked } from '../lib/ai/search';

// ---------------------------------------------------------------------------
// "Ask AI about Rohan" widget.
//
// For each question: rank the site's knowledge chunks in the browser, then ask
// the relay (Groq LLM) to answer from the top chunks, streaming the reply. If
// the relay is unconfigured, slow, rate-limited or down, answer from the
// ranked chunks directly ("site search") — the widget never shows an error.
// ---------------------------------------------------------------------------

type Source = { title: string; url: string };
type Msg = {
  role: 'user' | 'assistant';
  text: string;
  source?: 'ai' | 'search';
  sources?: Source[];
  streaming?: boolean;
  interrupted?: boolean;
};

const MAX_INPUT = 8000;

class RelayUnavailable extends Error {}

/**
 * Stream an answer from the relay. Calls onText with the accumulated text.
 * Throws RelayUnavailable if no answer text arrived (caller falls back);
 * returns { interrupted: true } if the stream broke after some text.
 */
async function streamFromRelay(
  history: Msg[],
  question: string,
  chunkIds: string[],
  onText: (t: string) => void
): Promise<{ interrupted: boolean }> {
  if (!CHAT_API_URL) throw new RelayUnavailable('not configured');
  const ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), FIRST_TOKEN_TIMEOUT_MS);
  const messages = [
    ...history
      .filter((m) => m.role === 'user' || m.source === 'ai')
      .filter((m) => m.text.trim())
      .slice(-5)
      .map((m) => ({ role: m.role, content: m.text })),
    { role: 'user', content: question },
  ];

  let text = '';
  try {
    const res = await fetch(CHAT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, chunkIds }),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) throw new RelayUnavailable(`status ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.trim()) onText(text);
      clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(), STALL_TIMEOUT_MS);
    }
    text += decoder.decode();
    if (!text.trim()) throw new RelayUnavailable('empty');
    onText(text);
    return { interrupted: false };
  } catch (e) {
    if (text.trim()) return { interrupted: true };
    throw e instanceof RelayUnavailable ? e : new RelayUnavailable(String(e));
  } finally {
    clearTimeout(timer);
  }
}

// Minimal markdown renderer for assistant replies (bold, italics, inline code,
// links, bullets, headings) — built with React elements, no raw HTML injection.
// Regexes avoid lookbehind so they parse on older Safari (< 16.4) too.

// *italic* / _italic_ in plain-text runs; ignores snake_case and "2 * 3".
const ITALIC_RE = /(^|[^\w*])([*_])([^\s*_](?:[^*_\n]*[^\s*_])?)\2(?![\w*])/g;

function renderItalics(text: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(ITALIC_RE)) {
    const idx = (m.index ?? 0) + m[1].length; // skip the boundary char
    if (idx > last) out.push(text.slice(last, idx));
    out.push(<em key={`${keyPrefix}-i${i++}`}>{m[3]}</em>);
    last = idx + m[3].length + 2;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]*\))/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(...renderItalics(text.slice(last, idx), `${keyPrefix}-t${i}`));
    const tok = m[0];
    if (tok.startsWith('**')) {
      // Render links / code inside bold text too (e.g. **[KubeMedic](/projects/kubemedic/)**).
      out.push(<strong key={`${keyPrefix}-b${i}`}>{renderInline(tok.slice(2, -2), `${keyPrefix}-b${i}`)}</strong>);
    } else if (tok.startsWith('`')) {
      out.push(
        <code key={`${keyPrefix}-c${i}`} className="rounded bg-slate-200/70 px-1 py-0.5 text-[0.85em] dark:bg-slate-800">
          {tok.slice(1, -1)}
        </code>
      );
    } else {
      const label = tok.slice(1, tok.indexOf(']'));
      const href = tok.slice(tok.indexOf('](') + 2, -1);
      const external = href.startsWith('http');
      out.push(
        <a
          key={`${keyPrefix}-a${i}`}
          href={href}
          target={external ? '_blank' : undefined}
          rel={external ? 'noreferrer' : undefined}
          className="font-semibold underline underline-offset-2"
        >
          {label}
        </a>
      );
    }
    last = idx + tok.length;
    i++;
  }
  if (last < text.length) out.push(...renderItalics(text.slice(last), `${keyPrefix}-t${i}`));
  return out;
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        // Markdown tables don't fit the narrow chat window: drop header
        // separators and show each row as a bullet ("cell — cell — cell").
        if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes('-')) return null;
        if (/^\s*\|.*\|\s*$/.test(line)) {
          const cells = line
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean);
          return (
            <div key={i} className="flex gap-1.5 pl-1">
              <span aria-hidden>•</span>
              <span>{renderInline(cells.join(' — '), `l${i}`)}</span>
            </div>
          );
        }
        const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        const heading = line.match(/^\s*#{1,4}\s+(.*)$/);
        if (bullet) {
          return (
            <div key={i} className="flex gap-1.5 pl-1">
              <span aria-hidden>•</span>
              <span>{renderInline(bullet[1], `l${i}`)}</span>
            </div>
          );
        }
        if (heading) {
          return (
            <div key={i} className="font-semibold">
              {renderInline(heading[1], `l${i}`)}
            </div>
          );
        }
        if (line.trim() === '') return <div key={i} className="h-1" />;
        return <div key={i}>{renderInline(line, `l${i}`)}</div>;
      })}
    </div>
  );
}

const sourcesFrom = (ranked: Ranked[]): Source[] => {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const { chunk } of ranked) {
    const key = `${chunk.title}|${chunk.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: chunk.title, url: chunk.url });
    if (out.length === 3) break;
  }
  return out;
};

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Other parts of the page (e.g. the hero's inline "ask-ai" box) can open the
  // chat, optionally with a question to send right away.
  const [pendingQ, setPendingQ] = useState<string | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const q = (e as CustomEvent<{ question?: string }>).detail?.question?.trim();
      (window as any).__askAiPending = null;
      setOpen(true);
      if (q) setPendingQ(q);
    };
    window.addEventListener('open-ask-ai', onOpen);
    // A question asked before this widget hydrated (it loads on idle).
    const early = (window as any).__askAiPending;
    if (typeof early === 'string') {
      (window as any).__askAiPending = null;
      setOpen(true);
      if (early.trim()) setPendingQ(early.trim());
    }
    return () => window.removeEventListener('open-ask-ai', onOpen);
  }, []);

  // Prefetch the knowledge file and start loading the semantic model in the
  // background as soon as the chat is opened.
  useEffect(() => {
    if (!open) return;
    loadKnowledge().catch(() => {});
    warmSemantic();
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs, busy, open]);

  // Auto-grow the textarea (up to ~6 lines).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, open]);

  const updateLast = (patch: Partial<Msg>) =>
    setMsgs((m) => {
      const copy = m.slice();
      copy[copy.length - 1] = { ...copy[copy.length - 1], ...patch };
      return copy;
    });

  const send = async (raw?: string) => {
    const q = (raw ?? input).trim().slice(0, MAX_INPUT);
    if (!q || busy) return;
    setInput('');
    setBusy(true);
    const history = msgs;
    setMsgs((m) => [...m, { role: 'user', text: q }]);

    let ranked: Ranked[] = [];
    try {
      ranked = await retrieve(q, 5);
    } catch {
      ranked = [];
    }

    let started = false;
    try {
      const { interrupted } = await streamFromRelay(
        history,
        q,
        ranked.map((r) => r.chunk.id),
        (text) => {
          if (!started) {
            started = true;
            setMsgs((m) => [...m, { role: 'assistant', text, source: 'ai', streaming: true }]);
          } else {
            updateLast({ text });
          }
        }
      );
      updateLast({ streaming: false, interrupted, sources: sourcesFrom(ranked) });
    } catch {
      // Relay unavailable → answer from on-site search instead.
      let answer: string;
      try {
        answer = composeSearchAnswer(ranked.length ? ranked : await retrieve(q, 3));
      } catch {
        answer =
          "I'm having trouble loading the site's knowledge right now. You can browse the [Projects](/projects/), [Publications](/research/) and [About](/about/) pages, or use the **Say Hi!** form on the home page.";
      }
      setMsgs((m) => [...m, { role: 'assistant', text: answer, source: 'search' }]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (open && pendingQ && !busy) {
      const q = pendingQ;
      setPendingQ(null);
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingQ, busy]);

  const waitingForFirstToken = busy && msgs[msgs.length - 1]?.role === 'user';

  return (
    <>
      {/* Floating launcher */}
      <button
        type="button"
        aria-label="Ask AI about Rohan"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-500 via-violet-500 to-emerald-500 px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_45px_rgba(16,24,40,0.35)] transition hover:scale-[1.03]"
      >
        <span aria-hidden>✦</span>
        <span className="hidden sm:inline">Ask AI about Rohan</span>
        <span className="sm:hidden">Ask AI</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="AI assistant"
          className="fixed bottom-20 right-4 left-4 z-[70] flex max-h-[72vh] flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_25px_70px_rgba(16,24,40,0.25)] backdrop-blur dark:border-slate-800/70 dark:bg-slate-950 sm:left-auto sm:w-[420px]"
        >
          <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3 dark:border-slate-800/70">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">Ask AI about Rohan</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Answers are grounded in this site's content</div>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
              className="rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-900 dark:hover:text-slate-50"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {msgs.length === 0 ? (
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Hi! Ask me anything about Rohan — his experience, projects, research, or skills. You can also paste a
                  job description and ask how well he fits.
                </p>
                <div className="mt-3 flex flex-col items-start gap-2">
                  {starterQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => send(q)}
                      className="rounded-2xl border border-slate-200/70 bg-white/70 px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800/70 dark:bg-slate-950/40 dark:text-slate-200 dark:hover:bg-slate-900"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-slate-900 px-3.5 py-2.5 text-sm text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'max-w-[90%] break-words rounded-2xl rounded-bl-md border border-slate-200/70 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 dark:border-slate-800/70 dark:bg-slate-900/60 dark:text-slate-100'
                  }
                >
                  {m.role === 'assistant' ? <FormattedText text={m.text} /> : m.text.length > 600 ? `${m.text.slice(0, 600)}…` : m.text}
                  {m.role === 'assistant' && m.streaming ? (
                    <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-slate-400 align-middle" aria-hidden />
                  ) : null}
                  {m.interrupted ? (
                    <div className="mt-1.5 text-xs italic opacity-70">(The answer was cut off — try asking again.)</div>
                  ) : null}
                  {m.source === 'ai' && !m.streaming && m.sources?.length ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2 text-[11px] dark:border-slate-800/70">
                      <span className="opacity-60">Sources:</span>
                      {m.sources.map((s) => (
                        <a
                          key={s.title}
                          href={s.url}
                          className="rounded-full border border-slate-200/80 px-2 py-0.5 font-medium hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          {s.title.length > 34 ? `${s.title.slice(0, 32)}…` : s.title}
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {m.source === 'search' ? (
                    <div className="mt-1.5 text-[10px] uppercase tracking-wide opacity-60">From site search</div>
                  ) : null}
                </div>
              </div>
            ))}

            {waitingForFirstToken ? (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md border border-slate-200/70 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800/70 dark:bg-slate-900/60 dark:text-slate-400">
                  Thinking…
                </div>
              </div>
            ) : null}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-end gap-2 border-t border-slate-200/70 px-3 py-3 dark:border-slate-800/70"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={MAX_INPUT}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Ask about Rohan, or paste a job description…"
              aria-label="Your question"
              className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-200/70 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 dark:border-slate-800/70 dark:bg-slate-950 dark:text-slate-50 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
            >
              Send
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}

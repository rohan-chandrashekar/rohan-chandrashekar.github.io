import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle, parsePayload, sseToText, buildSystemPrompt, LIMITS, _resetForTests } from '../lib/relay.js';

const ORIGIN = 'https://rohan-chandrashekar.github.io';
const ENV = { GROQ_API_KEY: 'test-key', KNOWLEDGE_URL: 'https://kb.test/knowledge.json', GROQ_BASE_URL: 'https://groq.test/v1' };
const KNOWLEDGE = {
  version: 'v1',
  core: 'Rohan Chandrashekar. MSCS @ ASU.',
  chunks: [
    { id: 'proj-kubemedic', kind: 'project', title: 'KubeMedic', url: '/projects/kubemedic/', text: 'Safety-gated Kubernetes incident copilot.' },
    { id: 'exp-0-hpe', kind: 'experience', title: 'Consultant — HPE', url: '/about/', text: 'Morpheus DLP customer PoC.' },
  ],
};

function sse(...parts) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(enc.encode(p));
      c.close();
    },
  });
}
const frame = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

function fakeFetch(groqResponses, calls = []) {
  return async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    if (String(url).startsWith('https://kb.test')) return new Response(JSON.stringify(KNOWLEDGE), { status: 200 });
    const next = groqResponses.shift();
    if (!next) throw new Error('unexpected groq call');
    if (next instanceof Error) throw next;
    return next;
  };
}

const req = (body, { origin = ORIGIN, method = 'POST', ip = '1.2.3.4' } = {}) =>
  new Request('https://relay.test/api/chat', {
    method,
    headers: { 'content-type': 'application/json', origin, 'x-forwarded-for': ip },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });

const ask = { messages: [{ role: 'user', content: 'What is KubeMedic?' }], chunkIds: ['proj-kubemedic'] };

beforeEach(() => _resetForTests());

test('CORS preflight: allowed vs other origins', async () => {
  const ok = await handle(req(null, { method: 'OPTIONS' }), ENV, { fetch: fakeFetch([]) });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  const bad = await handle(req(null, { method: 'OPTIONS', origin: 'https://evil.test' }), ENV, { fetch: fakeFetch([]) });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('rejects other origins and missing origin', async () => {
  assert.equal((await handle(req(ask, { origin: 'https://evil.test' }), ENV, { fetch: fakeFetch([]) })).status, 403);
  assert.equal((await handle(req(ask, { origin: '' }), ENV, { fetch: fakeFetch([]) })).status, 403);
});

test('503 when no API key configured', async () => {
  const r = await handle(req(ask), { ...ENV, GROQ_API_KEY: '' }, { fetch: fakeFetch([]) });
  assert.equal(r.status, 503);
});

test('streams answer text from SSE and labels the model', async () => {
  const calls = [];
  const groq = new Response(sse(frame('Kube'), frame('Medic is '), 'data: [DONE]\n\n'), { status: 200 });
  const r = await handle(req(ask), ENV, { fetch: fakeFetch([groq], calls) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-model'), 'openai/gpt-oss-120b');
  assert.equal(await r.text(), 'KubeMedic is ');
  const body = calls.find((c) => c.url.includes('groq.test')).body;
  assert.equal(body.stream, true);
  assert.equal(body.include_reasoning, false);
  assert.equal(body.messages[0].role, 'system');
  assert.match(body.messages[0].content, /Safety-gated Kubernetes/); // selected chunk included
  assert.doesNotMatch(body.messages[0].content, /Morpheus/); // unselected chunk excluded
  assert.equal(body.messages.at(-1).content, 'What is KubeMedic?');
});

test('rotates to the next model on 429 / 404 and on network errors', async () => {
  const calls = [];
  const responses = [
    new Response('{"error":"rate"}', { status: 429 }),
    new Error('timeout'),
    new Response(sse(frame('ok')), { status: 200 }),
  ];
  const r = await handle(req(ask), { ...ENV, GROQ_MODELS: 'a,b,c' }, { fetch: fakeFetch(responses, calls) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-model'), 'c');
  assert.deepEqual(calls.filter((c) => c.url.includes('groq')).map((c) => c.body.model), ['a', 'b', 'c']);
});

test('bad key (401) stops immediately with 503', async () => {
  const calls = [];
  const r = await handle(req(ask), { ...ENV, GROQ_MODELS: 'a,b' }, { fetch: fakeFetch([new Response('', { status: 401 })], calls) });
  assert.equal(r.status, 503);
  assert.equal(calls.filter((c) => c.url.includes('groq')).length, 1);
});

test('503 when every model fails', async () => {
  const r = await handle(req(ask), { ...ENV, GROQ_MODELS: 'a,b' }, {
    fetch: fakeFetch([new Response('', { status: 429 }), new Response('', { status: 500 })]),
  });
  assert.equal(r.status, 503);
});

test('falls back to server-side lexical pick when no chunk ids are sent', async () => {
  const calls = [];
  const groq = new Response(sse(frame('x')), { status: 200 });
  await handle(req({ messages: [{ role: 'user', content: 'Tell me about the Morpheus work' }] }), ENV, {
    fetch: fakeFetch([groq], calls),
  });
  const sys = calls.find((c) => c.url.includes('groq')).body.messages[0].content;
  assert.match(sys, /Morpheus DLP customer PoC/);
});

test('unknown chunk ids are ignored (cannot inject arbitrary context)', async () => {
  const calls = [];
  const groq = new Response(sse(frame('x')), { status: 200 });
  await handle(req({ messages: [{ role: 'user', content: 'hi' }], chunkIds: ['proj-kubemedic', 'nope', '<script>'] }), ENV, {
    fetch: fakeFetch([groq], calls),
  });
  const sys = calls.find((c) => c.url.includes('groq')).body.messages[0].content;
  assert.match(sys, /KubeMedic/);
  assert.doesNotMatch(sys, /nope|<script>/);
});

test('503 when the knowledge file cannot be loaded', async () => {
  const r = await handle(req(ask), ENV, { fetch: async () => new Response('', { status: 500 }) });
  assert.equal(r.status, 503);
});

test('per-IP rate limit', async () => {
  const now = () => 1_000_000;
  let last;
  for (let i = 0; i <= LIMITS.ratePerWindow; i++) {
    const groq = new Response(sse(frame('x')), { status: 200 });
    last = await handle(req(ask, { ip: '9.9.9.9' }), ENV, { fetch: fakeFetch([groq]), now });
  }
  assert.equal(last.status, 429);
  const other = await handle(req(ask, { ip: '8.8.8.8' }), ENV, {
    fetch: fakeFetch([new Response(sse(frame('x')), { status: 200 })]),
    now,
  });
  assert.equal(other.status, 200);
});

test('payload validation', () => {
  assert.ok(parsePayload(null).error);
  assert.ok(parsePayload({ messages: [] }).error);
  assert.ok(parsePayload({ messages: [{ role: 'system', content: 'x' }] }).error);
  assert.ok(parsePayload({ messages: [{ role: 'assistant', content: 'x' }] }).error);
  assert.ok(parsePayload({ messages: [{ role: 'user', content: 'x'.repeat(LIMITS.questionChars + 1) }] }).error);
  const many = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
  many.push({ role: 'user', content: 'last' });
  const p = parsePayload({ messages: many, chunkIds: ['a', 'a', 'b', 5] });
  assert.equal(p.messages.at(-1).content, 'last');
  assert.ok(p.messages.length <= LIMITS.historyKept);
  assert.equal(p.messages[0].role, 'user');
  assert.deepEqual(p.chunkIds, ['a', 'b']);
});

test('SSE parser handles split frames and strips <think> blocks', async () => {
  const f = frame('Hello <think>secret');
  const g = frame(' reasoning</think>world');
  const stream = sseToText(sse(f.slice(0, 10), f.slice(10) + g.slice(0, 5), g.slice(5), ': keep-alive\n\n', 'data: [DONE]\n\n'));
  assert.equal(await new Response(stream).text(), 'Hello world');
});

test('system prompt respects the context budget', () => {
  const big = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, title: `T${i}`, url: '/', text: 'x'.repeat(2000) }));
  const prompt = buildSystemPrompt({ core: 'core' }, big);
  assert.ok(prompt.length < LIMITS.contextChars + 3000);
  assert.match(prompt, /Never invent/);
});

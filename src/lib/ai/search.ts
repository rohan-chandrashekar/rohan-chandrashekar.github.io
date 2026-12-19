import type { Knowledge, KnowledgeChunk } from './knowledge';

// ---------------------------------------------------------------------------
// Client-side retrieval over /ai/knowledge.json.
//
//  1. Lexical BM25 (instant, zero download, works on every device).
//  2. Semantic search with a small sentence-embedding model (all-MiniLM-L6-v2,
//     ~23 MB, runs in the browser via transformers.js). Loaded in the
//     background when the chat opens; until it's ready (or if it can't load),
//     BM25 alone is used. Scores are blended when both are available.
//
// The ranked chunks are (a) sent by id to the relay as LLM context and
// (b) used to compose "site search" answers when the LLM is unavailable.
// ---------------------------------------------------------------------------

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';

let knowledgePromise: Promise<Knowledge> | null = null;

export function loadKnowledge(): Promise<Knowledge> {
  if (!knowledgePromise) {
    // 'no-cache' = revalidate with the server (cheap 304 via ETag) so visitors
    // never search a stale copy after a deploy (GitHub Pages sets max-age=600).
    knowledgePromise = fetch(`${import.meta.env.BASE_URL}ai/knowledge.json`, { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`knowledge ${r.status}`);
        return r.json() as Promise<Knowledge>;
      })
      .catch((e) => {
        knowledgePromise = null; // allow retry
        throw e;
      });
  }
  return knowledgePromise;
}

// ----------------------------- BM25 ---------------------------------------

const STOP = new Set(
  'a an and are as at be been by can could did do does for from had has have he her him his how i in is it its me my of on or our she so tell than that the their them then there these they this to was we were what when where which who whom why will with would you your about any some more most much rohan rohans chandrashekar please know experience experienced background tell give does'.split(
    ' '
  )
);

// Query-side synonyms so everyday recruiter wording hits the right passages.
// "kind…" tokens are hidden category tags added to every passage in the index
// (e.g. "kindexperience" on each job), so intent words like "role" or
// "languages" pull in the right *type* of passage without matching stray text.
const ALIASES: Record<string, string[]> = {
  // work history
  job: ['kindexperience'],
  jobs: ['kindexperience'],
  work: ['kindexperience'],
  worked: ['kindexperience'],
  working: ['kindexperience'],
  do: ['kindexperience'],
  did: ['kindexperience'],
  role: ['kindexperience'],
  roles: ['kindexperience'],
  responsibilities: ['kindexperience'],
  position: ['kindexperience'],
  employer: ['kindexperience'],
  employment: ['kindexperience'],
  career: ['kindexperience'],
  company: ['kindexperience'],
  companies: ['kindexperience'],
  experience: ['kindexperience'],
  professional: ['kindexperience'],
  // research
  paper: ['kindpublication'],
  papers: ['kindpublication'],
  research: ['kindpublication'],
  published: ['kindpublication'],
  publication: ['kindpublication'],
  publications: ['kindpublication'],
  journal: ['kindpublication'],
  // education
  degree: ['kindeducation'],
  degrees: ['kindeducation'],
  education: ['kindeducation'],
  school: ['kindeducation'],
  college: ['kindeducation'],
  university: ['kindeducation'],
  undergrad: ['kindeducation', 'bachelor'],
  undergraduate: ['kindeducation', 'bachelor'],
  bachelor: ['kindeducation'],
  bachelors: ['kindeducation', 'bachelor'],
  btech: ['kindeducation', 'bachelor'],
  masters: ['kindeducation', 'master'],
  graduate: ['kindeducation'],
  studies: ['kindeducation'],
  studying: ['kindeducation'],
  gpa: ['kindeducation', 'gpa'],
  grades: ['kindeducation', 'gpa'],
  // skills
  skills: ['kindskills'],
  skill: ['kindskills'],
  languages: ['kindskills'],
  language: ['kindskills'],
  programming: ['kindskills'],
  stack: ['kindskills'],
  technologies: ['kindskills'],
  tech: ['kindskills'],
  tools: ['kindskills'],
  frameworks: ['kindskills'],
  // projects
  project: ['kindproject'],
  projects: ['kindproject'],
  built: ['kindproject'],
  build: ['kindproject'],
  portfolio: ['kindproject'],
  top: ['kindproject', 'featured', 'flagship'],
  best: ['kindproject', 'featured', 'flagship'],
  strongest: ['kindproject', 'featured', 'flagship'],
  favorite: ['kindproject', 'featured', 'flagship'],
  flagship: ['kindproject', 'featured'],
  impressive: ['kindproject', 'featured', 'flagship'],
  notable: ['kindproject', 'featured', 'flagship'],
  // awards
  award: ['kindawards'],
  awards: ['kindawards'],
  won: ['kindawards'],
  recognition: ['kindawards'],
  certified: ['kindawards', 'certification'],
  certification: ['kindawards'],
  certifications: ['kindawards', 'certification'],
  certificate: ['kindawards', 'certification'],
  // community
  volunteer: ['kindcommunity', 'volunteering'],
  volunteering: ['kindcommunity'],
  community: ['kindcommunity'],
  // what others say
  mentor: ['kindrecommendation'],
  mentors: ['kindrecommendation'],
  manager: ['kindrecommendation'],
  managers: ['kindrecommendation'],
  colleagues: ['kindrecommendation'],
  coworkers: ['kindrecommendation'],
  recommend: ['kindrecommendation'],
  recommendation: ['kindrecommendation'],
  recommendations: ['kindrecommendation'],
  references: ['kindrecommendation'],
  testimonials: ['kindrecommendation'],
  say: ['kindrecommendation'],
  feedback: ['kindrecommendation'],
  // contact / availability
  contact: ['kindcontact'],
  reach: ['kindcontact'],
  email: ['kindcontact'],
  hire: ['kindcontact'],
  hiring: ['kindcontact'],
  available: ['kindcontact'],
  availability: ['kindcontact'],
  internships: ['kindcontact'],
  opportunities: ['kindcontact'],
  looking: ['kindcontact'],
  // topical synonyms
  llm: ['llm', 'language', 'model'],
  llms: ['llm', 'language', 'model'],
  genai: ['llm', 'agentic'],
  agents: ['agentic', 'agent'],
  agent: ['agentic'],
  k8s: ['kubernetes'],
  ml: ['machine', 'learning'],
  security: ['security', 'cybersecurity'],
  cyber: ['cybersecurity', 'security'],
  infosec: ['cybersecurity', 'security'],
  streaming: ['kafka', 'streaming', 'telemetry'],
  distributed: ['distributed', 'kafka', 'raft'],
  cloud: ['cloud', 'kubernetes', 'docker'],
  devops: ['ansible', 'kubernetes', 'helm', 'automation'],
  quantum: ['quantum', 'cryptography'],
  rag: ['retrieval', 'rag', 'vector'],
};

const stem = (t: string) =>
  t.length > 4 ? t.replace(/(ings|ing|edly|ies|ied|es|ed|s)$/, (m) => (m === 'ies' || m === 'ied' ? 'y' : '')) : t;

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/c\+\+/g, ' cplusplus ')
    .replace(/c#/g, ' csharp ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

type Index = {
  docs: { tf: Map<string, number>; len: number }[];
  df: Map<string, number>;
  avgLen: number;
};

function buildIndex(chunks: KnowledgeChunk[]): Index {
  const df = new Map<string, number>();
  const docs = chunks.map((c) => {
    // Title tokens count double.
    const toks = [...tokenize(`kind${c.kind}`), ...tokenize(c.title), ...tokenize(c.title), ...tokenize(c.text)];
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    return { tf, len: toks.length };
  });
  const avgLen = docs.reduce((a, d) => a + d.len, 0) / Math.max(docs.length, 1);
  return { docs, df, avgLen };
}

function bm25(index: Index, query: string): number[] {
  const raw = query.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
  const terms = new Set(tokenize(query));
  for (const w of raw) for (const a of ALIASES[w] ?? []) tokenize(a).forEach((t) => terms.add(t));
  const N = index.docs.length;
  const k1 = 1.2;
  const b = 0.75;
  return index.docs.map((d) => {
    let s = 0;
    for (const t of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = index.df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / index.avgLen)));
    }
    return s;
  });
}

// --------------------------- Semantic -------------------------------------

type Embedder = (texts: string[]) => Promise<number[][]>;
let embedderPromise: Promise<Embedder> | null = null;
let chunkVectors: { version: string; vectors: number[][] } | null = null;

/**
 * Skip the ~28 MB semantic model on phones/tablets (likely metered data) and
 * on slow or data-saver connections. Keyword search alone handles typical
 * recruiter questions well; the model mainly helps with unusual phrasing.
 */
function connectionIsConstrained(): boolean {
  const c = (navigator as any).connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType ?? ''))) return true;
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** Start loading the embedding model in the background (idempotent). */
export function warmSemantic(): void {
  if (embedderPromise || typeof window === 'undefined' || connectionIsConstrained()) return;
  embedderPromise = (async () => {
    const tjs: any = await import(/* @vite-ignore */ TRANSFORMERS_URL);
    const extractor = await tjs.pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
    const embed: Embedder = async (texts) => {
      const out = await extractor(texts, { pooling: 'mean', normalize: true });
      return out.tolist() as number[][];
    };
    const k = await loadKnowledge();
    const vectors: number[][] = [];
    const docs = k.chunks.map((c) => `${c.title}. ${c.text}`.slice(0, 1500));
    for (let i = 0; i < docs.length; i += 16) vectors.push(...(await embed(docs.slice(i, i + 16))));
    chunkVectors = { version: k.version, vectors };
    return embed;
  })();
  embedderPromise.catch(() => {
    /* semantic search unavailable — BM25 continues to work */
  });
}

export function semanticReady(): boolean {
  return chunkVectors !== null;
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

// ----------------------------- Public -------------------------------------

// Substantive passages outrank incidental mentions (e.g. "HPE" appears in many
// event titles, but a question about HPE is about the job).
const KIND_WEIGHT: Record<KnowledgeChunk['kind'], number> = {
  experience: 1.5,
  project: 1.3,
  publication: 1.3,
  education: 1.3,
  about: 1.2,
  skills: 1.1,
  awards: 1.1,
  contact: 1.0,
  builds: 0.9,
  milestones: 0.8,
  community: 0.8,
  activity: 0.7,
  recommendation: 0.6,
};

let indexCache: { version: string; index: Index } | null = null;

export type Ranked = { chunk: KnowledgeChunk; score: number };

/** Pure ranking (exported for tests). `sem` = cosine similarity per chunk, if available. */
export function rankChunks(kb: Knowledge, query: string, k = 5, sem: number[] | null = null): Ranked[] {
  if (!indexCache || indexCache.version !== kb.version) indexCache = { version: kb.version, index: buildIndex(kb.chunks) };
  const lex = bm25(indexCache.index, query);
  const lexMax = Math.max(...lex, 0);
  const scored = kb.chunks.map((chunk, i) => {
    const l = lexMax > 0 ? lex[i] / lexMax : 0; // 0..1
    const s = sem ? Math.max(0, (sem[i] - 0.15) / 0.6) : 0; // cosine -> ~0..1
    const base = sem ? 0.45 * l + 0.55 * s : l;
    return { chunk, score: base * KIND_WEIGHT[chunk.kind] };
  });
  return scored
    .filter((r) => r.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function retrieve(query: string, k = 5): Promise<Ranked[]> {
  const kb = await loadKnowledge();
  let sem: number[] | null = null;
  if (chunkVectors && chunkVectors.version === kb.version && embedderPromise) {
    try {
      const embed = await embedderPromise;
      const [qv] = await embed([query.slice(0, 1500)]);
      sem = chunkVectors.vectors.map((v) => dot(qv, v));
    } catch {
      sem = null;
    }
  }
  return rankChunks(kb, query, k, sem);
}

// -------------------- Fallback answer composition -------------------------

const KIND_LABEL: Partial<Record<KnowledgeChunk['kind'], string>> = {
  project: 'Project',
  publication: 'Publication',
  experience: 'Experience',
  education: 'Education',
  activity: 'Activity',
  recommendation: 'Recommendation',
};

function excerpt(text: string, max = 420): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  return (end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '')) + ' …';
}

/** Compose a readable answer from the top-ranked passages (no LLM). */
export function composeSearchAnswer(ranked: Ranked[]): string {
  if (!ranked.length) {
    return "I couldn't find that on this site. Try asking about Rohan's experience, projects, research, education, or skills — or use the **Say Hi!** form on the [home page](/) to ask him directly.";
  }
  const top = ranked.slice(0, 3);
  const lines = top.map(({ chunk }) => {
    const label = KIND_LABEL[chunk.kind];
    // Passages often open with their own title; don't print it twice.
    // Internal ranking tag from knowledge.ts; not meant for visitors.
    const text = chunk.text.replace(/^Featured flagship project \(one of his top projects\)\.\s*/, '');
    const body = text.startsWith(chunk.title) ? text.slice(chunk.title.length).replace(/^[\s:—-]+/, '').replace(/^\(([^)]{1,60})\):?\s*/, '$1. ') : text;
    return `- **${label ? `${label}: ` : ''}${chunk.title}** — ${excerpt(body)} [More](${chunk.url})`;
  });
  return `Here's what I found on the site:\n${lines.join('\n')}`;
}

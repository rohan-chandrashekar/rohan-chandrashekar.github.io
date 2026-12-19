import React, { useEffect, useMemo, useRef, useState } from 'react';

type Item = {
  title: string;
  meta?: string[];
  link: string;
  cta: string;
  tags?: string[];
  summary?: string;
};

type Props = {
  items: Item[];
};

function ensurePeriod(s: string) {
  const t = s.trim();
  if (!t) return '';
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function metaToParagraph(meta?: string[]) {
  if (!meta?.length) return '';
  return meta.map(ensurePeriod).join(' ');
}

function uniq(arr: string[]) {
  return Array.from(new Set(arr));
}

function inferTags(title: string) {
  const t = title.toLowerCase();
  const tags: string[] = [];
  if (t.includes('quantum')) tags.push('Quantum');
  if (t.includes('crypt')) tags.push('Cryptography');
  if (t.includes('nlp')) tags.push('NLP');
  if (t.includes('mental health')) tags.push('Mental Health');
  if (t.includes('federated')) tags.push('Federated Learning');
  if (t.includes('bank') || t.includes('transaction')) tags.push('Finance');
  if (t.includes('anomal')) tags.push('Anomaly Detection');
  if (t.includes('large language') || t.includes('llm')) tags.push('LLM Security');
  if (t.includes('container')) tags.push('Container Security');
  if (t.includes('python')) tags.push('Python');
  if (t.includes('text editor')) tags.push('Tooling');
  return tags.length ? tags : ['Research'];
}

function bibtexFor(item: Item) {
  const year = (item.meta || []).join(' ').match(/20\d{2}/)?.[0] ?? '2024';
  const venue = (item.meta && item.meta[0]) || 'Portfolio publication';
  const key =
    'chandrashekar' +
    year +
    (item.title.split(/\s+/).find((w) => w.length > 3) || 'work').toLowerCase().replace(/[^a-z]/g, '');
  return `@misc{${key},
  author = {Chandrashekar, Rohan},
  title = {${item.title}},
  year = {${year}},
  howpublished = {${venue}},
  url = {${item.link}}
}`;
}

// "Research Paper Submitted - IEEE …" → kind + venue
export function kindOf(cta: string) {
  const head = cta.split(' - ')[0].toLowerCase();
  if (head.includes('journal')) return { key: 'journal', label: 'journal-article' };
  if (head.includes('talk')) return { key: 'talk', label: 'lightning-talk' };
  if (head.includes('white')) return { key: 'white-paper', label: 'white-paper' };
  return { key: 'paper', label: 'conference-paper' };
}

function statusOf(meta?: string[]) {
  const m = (meta || []).join(' ');
  if (/best paper award/i.test(m)) return { text: '★ best paper award', cls: 'border-amber-400/40 bg-amber-400/10 text-amber-600 dark:text-amber-300' };
  if (/under review/i.test(m)) return { text: '◷ under review', cls: 'border-sky-400/40 bg-sky-400/10 text-sky-600 dark:text-sky-300' };
  if (/accepted for publication/i.test(m)) return { text: '✓ accepted', cls: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-600 dark:text-emerald-300' };
  if (/presented|delivered/i.test(m)) return { text: '✓ presented', cls: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-600 dark:text-emerald-300' };
  if (/submitted/i.test(m)) return { text: '↑ submitted', cls: 'border-slate-400/40 bg-slate-400/10 text-slate-600 dark:text-slate-300' };
  return null;
}

function CopyBibtex({ item }: { item: Item }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.clipboard?.writeText(bibtexFor(item)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="relative z-10 rounded-md border border-slate-200/80 px-2 py-0.5 font-mono text-[11px] text-slate-600 transition hover:border-violet-400/60 hover:text-slate-900 dark:border-slate-700/80 dark:text-slate-300 dark:hover:text-white"
      aria-label={`Copy BibTeX citation for ${item.title}`}
    >
      {copied ? 'copied ✓' : 'copy bibtex'}
    </button>
  );
}

const KINDS = [
  { key: 'all', label: '--all' },
  { key: 'paper', label: '--papers' },
  { key: 'journal', label: '--journal' },
  { key: 'talk', label: '--talks' },
  { key: 'white-paper', label: '--white-papers' },
];

export default function ResearchExplorer({ items }: Props) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const normalized = useMemo(() => {
    return items.map((it, i) => {
      const tags = (it.tags?.length ? it.tags : inferTags(it.title)).map((s) => s.trim());
      const search = `${it.title} ${(it.meta || []).join(' ')} ${it.summary || ''} ${tags.join(' ')}`.toLowerCase();
      const year = (it.meta || []).join(' ').match(/20\d{2}/)?.[0] ?? it.cta.match(/20\d{2}/)?.[0] ?? '';
      const venue = it.cta.split(' - ').slice(1).join(' - ');
      return { ...it, tags, search, n: i + 1, kind: kindOf(it.cta), status: statusOf(it.meta), year, venue };
    });
  }, [items]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return normalized.filter((it) => (kind === 'all' || it.kind.key === kind) && (!query || it.search.includes(query)));
  }, [normalized, q, kind]);

  const present = new Set(normalized.map((n) => n.kind.key));

  return (
    <div>
      <div className="term">
        <div className="term-bar"><i /><i /><i /><span>~/papers — search</span></div>
        <div className="p-3 sm:p-4">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 font-mono text-sm focus-within:border-violet-400/60 focus-within:ring-2 focus-within:ring-violet-400/20 dark:border-slate-800/80 dark:bg-slate-950/50">
            <span className="shrink-0 text-emerald-600 dark:text-emerald-400">$ grep -i</span>
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="quantum, NLP, security…"
              aria-label="Search publications"
              className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-50 dark:placeholder:text-slate-500"
            />
            <kbd className="hidden shrink-0 rounded border border-slate-200 px-1.5 text-[10px] text-slate-400 sm:inline dark:border-slate-700">⌘K</kbd>
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Filter by type">
            {KINDS.filter((k) => k.key === 'all' || present.has(k.key)).map((k) => (
              <button key={k.key} type="button" className="flag-chip" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>
                {k.label}
              </button>
            ))}
            <span className="ml-auto font-mono text-[11px] text-slate-400 dark:text-slate-500" aria-live="polite">
              {filtered.length} / {normalized.length}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {filtered.map((r) => {
          const best = /best paper award/i.test((r.meta || []).join(' '));
          return (
            <a
              key={r.link}
              href={r.link}
              target="_blank"
              rel="noreferrer"
              data-tilt="4"
              className={`term tilt group flex flex-col ${best ? 'holo bento-hero lg:col-span-2' : ''}`}
            >
              {best ? <span className="beam" aria-hidden="true" /> : null}
              <div className="term-bar">
                <i /><i /><i />
                <span>[{String(r.n).padStart(2, '0')}] {r.kind.label}{r.year ? ` · ${r.year}` : ''}</span>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <CopyBibtex item={r} />
                  <b className="hidden font-normal text-slate-400 group-hover:text-slate-700 sm:inline dark:group-hover:text-slate-200">open ↗</b>
                </div>
              </div>
              <div className="tilt-pop relative flex flex-1 flex-col p-5">
                {r.status ? (
                  <span className={`mb-3 inline-flex w-fit rounded-full border px-2 py-0.5 font-mono text-[11px] ${r.status.cls}`}>{r.status.text}</span>
                ) : null}
                <h3 className={`font-display font-bold tracking-tight ${best ? 'holo-text text-2xl sm:text-3xl' : 'text-xl text-slate-950 dark:text-white'}`}>
                  {r.title}
                </h3>
                {r.venue ? <div className="mt-2 font-mono text-[12px] text-violet-600 dark:text-violet-400">@ {r.venue}</div> : null}
                {(r.summary || r.meta?.length) ? (
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {r.summary}{r.summary && r.meta?.length ? ' ' : ''}{metaToParagraph(r.meta)}
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-md border border-slate-200/80 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 dark:border-slate-800/80 dark:text-slate-400">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </a>
          );
        })}
        {filtered.length === 0 ? (
          <p className="py-10 text-center font-mono text-sm text-slate-500 lg:col-span-2">grep: no matches — try another term or --all.</p>
        ) : null}
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import ParticleSystem, { type SystemNode } from './ParticleSystem';

type Metric = { value: number; decimals?: number; prefix?: string; suffix?: string; label: string; sub: string };
type Cta = { label: string; href: string; external?: boolean; primary?: boolean };

type Props = {
  firstName: string;
  lastName: string;
  oneLiner: string;
  intro: string;
  roles: string[];
  imageSrc: string;
  imageAlt: string;
  questions: string[];
  metrics: Metric[];
  ctas: Cta[];
  nodes: SystemNode[];
  edges: [number, number][];
};

// ---------------------------------------------------------------------------
// small hooks
// ---------------------------------------------------------------------------

/** Types a string once, character by character. */
function useTypeOnce(text: string, speed = 45, delay = 300, enabled = true) {
  const [out, setOut] = useState(enabled ? '' : text);
  useEffect(() => {
    if (!enabled) return setOut(text);
    let i = 0;
    let timer: number;
    const tick = () => {
      i++;
      setOut(text.slice(0, i));
      if (i < text.length) timer = window.setTimeout(tick, speed);
    };
    timer = window.setTimeout(tick, delay);
    return () => window.clearTimeout(timer);
  }, [text, speed, delay, enabled]);
  return out;
}

/** Cycles through words: type, hold, delete, next. */
function useTypeCycle(words: string[], enabled = true, startDelay = 1200) {
  const [out, setOut] = useState(enabled ? '' : words[0] ?? '');
  useEffect(() => {
    if (!enabled || !words.length) return;
    let w = 0;
    let i = 0;
    let deleting = false;
    let timer: number;
    const step = () => {
      const word = words[w];
      if (!deleting) {
        i++;
        setOut(word.slice(0, i));
        if (i === word.length) {
          deleting = true;
          timer = window.setTimeout(step, 1700);
          return;
        }
        timer = window.setTimeout(step, 55 + Math.random() * 40);
      } else {
        i--;
        setOut(word.slice(0, i));
        if (i === 0) {
          deleting = false;
          w = (w + 1) % words.length;
          timer = window.setTimeout(step, 250);
          return;
        }
        timer = window.setTimeout(step, 28);
      }
    };
    timer = window.setTimeout(step, startDelay);
    return () => window.clearTimeout(timer);
  }, [words, enabled, startDelay]);
  return out;
}

function CountUp({ m, run, enabled }: { m: Metric; run: boolean; enabled: boolean }) {
  const [v, setV] = useState(enabled ? 0 : m.value);
  useEffect(() => {
    if (!enabled) return setV(m.value);
    if (!run) return;
    let raf = 0;
    const start = performance.now();
    const dur = 1600;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      setV(m.value * e);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [m.value, run, enabled]);
  return (
    <span className="tabular-nums">
      {m.prefix}
      {v.toFixed(m.decimals ?? 0)}
      {m.suffix}
    </span>
  );
}

// ---------------------------------------------------------------------------

export default function HeroV3(props: Props) {
  const { firstName, lastName, oneLiner, intro, roles, imageSrc, imageAlt, questions, metrics, ctas, nodes, edges } =
    props;
  const reduce = !!useReducedMotion();
  const animate = !reduce;

  const prompt = useTypeOnce('whoami', 90, 350, animate);
  const role = useTypeCycle(roles, animate, 1500);
  const placeholder = useTypeCycle(questions, animate, 2600);

  const [q, setQ] = useState('');
  const [metricsOn, setMetricsOn] = useState(false);
  const metricsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = metricsRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setMetricsOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const ask = (text: string) => {
    const question = text.trim();
    // Stash in case the chat widget hasn't hydrated yet (it loads on idle).
    (window as any).__askAiPending = question || null;
    window.dispatchEvent(new CustomEvent('open-ask-ai', { detail: { question } }));
    setQ('');
  };

  const letters = useMemo(
    () => [
      { word: firstName, cls: 'text-slate-950 dark:text-white' },
      { word: lastName, cls: 'hero-gradient-text' },
    ],
    [firstName, lastName]
  );

  return (
    <section className="relative isolate pt-6 sm:pt-8">
      {/* Ambient glow */}
      <div aria-hidden className="pointer-events-none absolute -inset-x-40 -top-40 bottom-0 -z-10 overflow-hidden">
        <div className="absolute right-[10%] top-[8%] h-[520px] w-[520px] rounded-full bg-violet-500/20 blur-[120px] dark:bg-violet-600/25" />
        <div className="absolute left-[5%] top-[30%] h-[380px] w-[380px] rounded-full bg-sky-400/15 blur-[110px] dark:bg-sky-500/15" />
        <div className="absolute bottom-0 right-[30%] h-[300px] w-[300px] rounded-full bg-emerald-400/10 blur-[100px]" />
        <div className="hero-grid absolute inset-0" />
      </div>

      <div className="relative lg:min-h-[calc(100svh-7rem)]">
        {/* The live system: block on mobile, full-bleed background on desktop */}
        <div className="relative h-[320px] sm:h-[380px] lg:absolute lg:inset-0 lg:h-auto hero-canvas-mask">
          <ParticleSystem nodes={nodes} edges={edges} className="absolute inset-0 h-full w-full" />
          <div className="pointer-events-none absolute bottom-3 right-3 hidden font-mono text-[11px] text-slate-500 lg:bottom-auto lg:top-[9%] lg:right-[8%] lg:block dark:text-slate-500">
            drag to spin · click a node
          </div>
        </div>

        {/* Text layer: pointer-events off so the canvas still gets the mouse */}
        <div className="pointer-events-none relative z-10 flex flex-col justify-center pb-6 lg:min-h-[calc(100svh-7rem)] lg:max-w-[62%] lg:pb-44">
          {/* terminal prompt */}
          <motion.div
            initial={animate ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="pointer-events-auto flex items-center gap-3"
          >
            <img
              src={imageSrc}
              alt={imageAlt}
              className="h-11 w-11 rounded-full object-cover object-top ring-2 ring-sky-400/50 ring-offset-2 ring-offset-white dark:ring-offset-slate-950"
              loading="eager"
            />
            <div className="rounded-xl border border-slate-200/80 bg-white/70 px-3 py-1.5 font-mono text-[13px] text-slate-700 backdrop-blur dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <span className="text-emerald-600 dark:text-emerald-400">rohan@asu</span>
              <span className="text-slate-400">:</span>
              <span className="text-sky-600 dark:text-sky-400">~</span>
              <span className="text-slate-400">$ </span>
              <span>{prompt}</span>
              <span className="hero-caret" aria-hidden>
                ▍
              </span>
            </div>
          </motion.div>

          {/* name */}
          <h1
            className="mt-6 whitespace-nowrap font-display font-bold leading-[0.92] tracking-[-0.035em] text-[clamp(2.5rem,6.1vw,5.4rem)]"
            aria-label={`${firstName} ${lastName}`}
          >
            {letters.map(({ word, cls }, wi) => (
              <span key={word} className="block overflow-hidden pb-[0.08em]" aria-hidden>
                {word.split('').map((ch, i) => (
                  <motion.span
                    key={i}
                    className={`inline-block ${cls}`}
                    initial={animate ? { y: '110%', rotate: 6, opacity: 0 } : false}
                    animate={{ y: '0%', rotate: 0, opacity: 1 }}
                    transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: 0.5 + wi * 0.18 + i * 0.035 }}
                  >
                    {ch}
                  </motion.span>
                ))}
              </span>
            ))}
          </h1>

          {/* role typewriter */}
          <motion.div
            initial={animate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.2, duration: 0.6 }}
            className="mt-5 flex items-center gap-2 font-mono text-base sm:text-lg"
          >
            <span className="text-violet-500 dark:text-violet-400">&gt;</span>
            <span className="text-slate-500 dark:text-slate-400">building</span>
            <span className="font-semibold text-slate-900 dark:text-white">{role}</span>
            <span className="hero-caret text-sky-500" aria-hidden>
              ▍
            </span>
            <span className="sr-only">{roles.join(', ')}</span>
          </motion.div>

          <motion.p
            initial={animate ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.35, duration: 0.6 }}
            className="mt-4 max-w-2xl text-pretty text-sm font-medium text-slate-700 sm:text-base dark:text-slate-300"
          >
            {oneLiner}
          </motion.p>
          <motion.p
            initial={animate ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.45, duration: 0.6 }}
            className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-slate-600 dark:text-slate-400"
          >
            {intro}
          </motion.p>

          {/* inline AI */}
          <motion.form
            initial={animate ? { opacity: 0, y: 12 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.6, duration: 0.6 }}
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
            className="pointer-events-auto mt-7 w-full max-w-xl"
          >
            <label htmlFor="hero-ask" className="sr-only">
              Ask my AI anything about me
            </label>
            <div className="hero-ask">
            <div className="hero-ask-inner flex items-center gap-2 rounded-2xl bg-white/85 py-2 pl-4 pr-2 backdrop-blur dark:bg-slate-950/85">
              <span className="shrink-0 font-mono text-sm font-semibold text-transparent bg-clip-text bg-gradient-to-r from-sky-500 via-violet-500 to-emerald-500">
                ask-ai&nbsp;›
              </span>
              <input
                id="hero-ask"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={placeholder || 'Ask anything about me…'}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                Ask ↵
              </button>
            </div>
            </div>
            <p className="mt-2 pl-1 font-mono text-[11px] text-slate-500 dark:text-slate-500">
              Answers come from an AI that has read this whole site.
            </p>
          </motion.form>

          {/* CTAs */}
          <motion.div
            initial={animate ? { opacity: 0, y: 12 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.75, duration: 0.6 }}
            className="pointer-events-auto mt-6 flex flex-wrap items-center gap-3"
          >
            {ctas.map((c) => (
              <a
                key={c.label}
                href={c.href}
                target={c.external ? '_blank' : undefined}
                rel={c.external ? 'noreferrer' : undefined}
                className={
                  c.primary
                    ? 'group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-500 via-violet-500 to-emerald-500 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_40px_-10px_rgba(139,92,246,0.7)] transition hover:-translate-y-0.5'
                    : 'inline-flex items-center gap-2 rounded-full border border-slate-300/80 bg-white/60 px-5 py-2.5 text-sm font-semibold text-slate-800 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100 dark:hover:bg-slate-900'
                }
              >
                {c.label}
                {c.external ? <span aria-hidden>↗</span> : null}
              </a>
            ))}
          </motion.div>
        </div>

        {/* telemetry strip */}
        <motion.div
          ref={metricsRef}
          initial={animate ? { opacity: 0, y: 16 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.9, duration: 0.7 }}
          className="relative z-10 mt-4 lg:absolute lg:inset-x-0 lg:bottom-4 lg:mt-0"
        >
          <div className="rounded-2xl border border-slate-200/80 bg-white/70 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/60">
            <div className="flex items-center gap-2 border-b border-slate-200/70 px-4 py-2 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              live · telemetry
            </div>
            <div className="grid grid-cols-2 divide-slate-200/70 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x dark:divide-slate-800/70">
              {metrics.map((m) => (
                <div key={m.label} className="px-4 py-3 last:col-span-2 sm:last:col-span-1">
                  <div className="font-mono text-2xl font-semibold tracking-tight text-slate-950 sm:text-[1.7rem] dark:text-white">
                    <CountUp m={m} run={metricsOn} enabled={animate} />
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">{m.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

import React, { useMemo, useRef } from "react";
import { motion, useReducedMotion, useScroll } from "framer-motion";
import { activities, type Activity } from "../lib/constants/activities";
import SmoothSlideshow from "./SmoothSlideshow";
import { useReveal } from "../lib/useReveal";

const ease = [0.22, 1, 0.36, 1] as const;

// One colour per category, used for the chip, the timeline dot and its glow.
const CAT: Record<string, { chip: string; dot: string }> = {
  Corporate: { chip: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/40', dot: '#34d399' },
  Education: { chip: 'text-amber-600 dark:text-amber-300 border-amber-500/40', dot: '#fbbf24' },
  Research: { chip: 'text-violet-600 dark:text-violet-400 border-violet-500/40', dot: '#a78bfa' },
  Volunteering: { chip: 'text-rose-600 dark:text-rose-400 border-rose-500/40', dot: '#fb7185' },
  Certification: { chip: 'text-sky-600 dark:text-sky-400 border-sky-500/40', dot: '#38bdf8' },
};
const catOf = (c: string) => CAT[c] ?? { chip: 'text-cyan-600 dark:text-cyan-400 border-cyan-500/40', dot: '#22d3ee' };
const flag = (c: string) => c.toLowerCase().replace(/[^a-z]+/g, '-');

function MediaPane({ activity }: { activity: Activity }) {
  const { ref, hidden } = useReveal();

  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={hidden ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease }}
      className="term"
    >
      <div className="term-bar">
        <i /><i /><i />
        <span>~/activities/{activity.id}/photos</span>
        <b className="ml-auto font-normal">{activity.images?.length ?? 0} img</b>
      </div>
      <SmoothSlideshow
        images={activity.images}
        altBase={activity.title}
        playing={true}
        fit="contain"
        aspectClass="aspect-[16/11]"
      />
    </motion.div>
  );
}

function TextPane({ activity }: { activity: Activity }) {
  const { ref, hidden } = useReveal();

  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={hidden ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease }}
    >
      <div className="term tilt h-full" data-tilt="3">
      <div className="term-bar">
        <i /><i /><i />
        <span>{activity.when}{activity.location ? ` · ${activity.location}` : ''}</span>
      </div>
      <div className="p-4 md:p-5">
      <span className={`inline-flex rounded-md border px-1.5 py-0.5 font-mono text-[11px] ${catOf(activity.category).chip}`}>
        --{flag(activity.category)}
      </span>

      <h3 className="mt-2.5 font-display text-lg md:text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
        {activity.title}
      </h3>

      {activity.subtitle ? (
        <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300 line-clamp-1">{activity.subtitle}</p>
      ) : null}

      <div className="mt-2 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
        <p>{activity.description}</p>

        {activity.highlights?.length ? (
          <ul className="mt-2 space-y-1.5">
            {activity.highlights.map((h) => (
              <li key={h} className="flex gap-2">
                <span className="mt-[3px] shrink-0 font-mono text-[11px] text-violet-500 dark:text-violet-400">›</span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      
  <div className="mt-2 flex items-center justify-end">
    {activity.links?.length ? (
      <div className="flex flex-wrap gap-2">
        {activity.links.map((l) => (
          <a
            key={l.href}
            href={l.href}
            target="_blank"
            rel="noreferrer"
            className="relative z-10 rounded-md border border-slate-200/80 px-2 py-0.5 font-mono text-[11px] text-slate-700 transition hover:border-violet-400/60 hover:text-slate-950 dark:border-slate-700/80 dark:text-slate-200 dark:hover:text-white"
          >
            {l.label} ↗
          </a>
        ))}
      </div>
    ) : (
      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400"> </span>
    )}
  </div>
      </div>
      </div>
</motion.div>
  );
}

function Marker({ color }: { color: string }) {
  const { ref, hidden } = useReveal();
  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={hidden ? { opacity: 0, scale: 0.9 } : { opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease }}
      className="act-dot mt-4 h-3.5 w-3.5 rounded-full"
      style={{ background: color, ['--dot' as any]: color }}
    />
  );
}

export default function ActivitiesFeedSide() {
  const items = useMemo(() => activities, []);
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start 0.25", "end 0.9"],
  });

  return (
    <div ref={sectionRef} className="relative">
      {/* Center timeline line */}
      <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 hidden w-px -translate-x-1/2 bg-slate-200/80 lg:block dark:bg-slate-800/80" />
      <motion.div
        className="pointer-events-none absolute left-1/2 top-0 bottom-0 hidden w-[2px] -translate-x-1/2 bg-gradient-to-b from-violet-500 via-sky-400 to-emerald-400 shadow-[0_0_12px_rgba(139,92,246,0.6)] lg:block"
        style={{ scaleY: scrollYProgress, transformOrigin: "top" as const }}
      />

      <div className="space-y-6 lg:space-y-8">
        {items.map((a, idx) => {
          const year = a.date?.slice(0, 4) || "";
          const prevYear = idx > 0 ? items[idx - 1].date?.slice(0, 4) || "" : "";
          const showYear = idx === 0 || year !== prevYear;

          return (
            <React.Fragment key={a.id}>
              {showYear ? (
                <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr),120px,minmax(0,1fr)] items-center py-1">
                  <div className="hidden lg:block" />
                  <div className="flex justify-center">
                    <div className="rounded-lg border border-violet-400/40 bg-white/80 px-3 py-1 font-mono text-[12px] font-semibold text-violet-700 shadow-[0_0_24px_rgba(139,92,246,0.25)] backdrop-blur dark:bg-slate-950/80 dark:text-violet-300">
                      tag: {year}
                    </div>
                  </div>
                  <div className="hidden lg:block" />
                </div>
              ) : null}

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr),120px,minmax(0,1fr)] lg:gap-8 items-start">
                {/* Left lane: alternates between media and text */}
                <div className="hidden lg:block lg:pr-2">
                  {idx % 2 === 0 ? <MediaPane activity={a} /> : <TextPane activity={a} />}
                </div>

                {/* Middle marker */}
                <div className="relative flex justify-center">
                  <div className="flex flex-col items-center">
                    <Marker color={catOf(a.category).dot} />
                    <div className="mt-2 max-w-[12rem] text-center font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                      {a.when}{a.location ? ` · ${a.location}` : ""}
                    </div>
                  </div>
                </div>

                {/* Right lane: alternates opposite of left */}
                <div className="hidden lg:block lg:pl-2">
                  {idx % 2 === 0 ? <TextPane activity={a} /> : <MediaPane activity={a} />}
                </div>

                {/* Mobile: stacked */}
                <div className="lg:hidden space-y-3">
                  <MediaPane activity={a} />
                  <TextPane activity={a} />
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

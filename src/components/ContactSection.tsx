import React, { useMemo, useState } from 'react';
import MotionReveal from './MotionReveal';

type Props = {
  email: string;
};

export default function ContactSection({ email }: Props) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [message, setMessage] = useState('');

  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const draft = useMemo(() => {
    const to = email && email.includes('@') ? email : 'your-email@example.com';
    const subject = `Portfolio inquiry from ${name.trim() || 'Someone'}`;
    const body = `Name: ${name.trim() || '-'}\nEmail: ${from.trim() || '-'}\n\nMessage:\n${message.trim()}\n`;
    const q = (k: Record<string, string>) =>
      Object.entries(k)
        .map(([key, v]) => `${key}=${encodeURIComponent(v)}`)
        .join('&');
    return {
      to,
      mailto: `mailto:${to}?${q({ subject, body })}`,
      // Web compose screens, for visitors without a desktop mail app.
      gmail: `https://mail.google.com/mail/?view=cm&fs=1&${q({ to, su: subject, body })}`,
      outlook: `https://outlook.office.com/mail/deeplink/compose?${q({ to, subject, body })}`,
    };
  }, [email, name, from, message]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setError('Please write a short message first.');
      return;
    }
    setError('');
    setSent(true);
    // Opens the visitor's default mail app with the message pre-filled.
    // If they have none, the Gmail / Outlook buttons below take over.
    window.location.href = draft.mailto;
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(draft.to);
    } catch {
      // Older browsers / non-secure contexts
      const t = document.createElement('textarea');
      t.value = draft.to;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const chip =
    'inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:-translate-y-0.5 hover:border-slate-300 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-100 dark:hover:border-slate-600';

  return (
    <section className="mt-28" id="contact">
      <div>
        <MotionReveal>
          <div className="card rounded-3xl p-6 sm:p-9 dark:bg-slate-950/40 dark:border-slate-800/60">
            <div>
              <div className="section-kicker">02 / contact</div>
              <h2 className="section-title">Say Hi!</h2>
              <p className="mt-3 text-slate-600 dark:text-slate-400">
                My inbox is always open — for ideas, opportunities, and nerdy conversations.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
              {/* Left: message */}
              <MotionReveal
                y={10}
                className="rounded-3xl border border-slate-200/70 bg-white/60 p-5 backdrop-blur dark:border-slate-800/70 dark:bg-slate-950/30"
              >
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  Want to reach out? Share an idea? Or just say “hi”?
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  I love collaborating with people who build things with taste, curiosity, and impact.
                </p>

                <ul className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-200">
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-950/80 dark:bg-slate-100/80" />
                    <span>Project collaboration / internships</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-950/80 dark:bg-slate-100/80" />
                    <span>Research, papers, and “what if we tried…” ideas</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-950/80 dark:bg-slate-100/80" />
                    <span>Talks, mentoring, and community work</span>
                  </li>
                </ul>
              </MotionReveal>

              {/* Right: form */}
              <MotionReveal y={10} delay={0.05}>
              <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4">
                <label className="grid gap-2">
                  <span className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300">
                    Your name
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-300 focus:ring-2 focus:ring-slate-950/10 dark:border-slate-800/70 dark:bg-slate-950/30 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-700 dark:focus:ring-slate-50/10"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300">
                    Your email
                  </span>
                  <input
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    placeholder="jane@company.com"
                    type="email"
                    className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-300 focus:ring-2 focus:ring-slate-950/10 dark:border-slate-800/70 dark:bg-slate-950/30 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-700 dark:focus:ring-slate-50/10"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300">
                    Message
                  </span>
                  <textarea
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (error) setError('');
                    }}
                    required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'contact-error' : undefined}
                    placeholder="What would you like to build together?"
                    rows={6}
                    className="rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-300 focus:ring-2 focus:ring-slate-950/10 dark:border-slate-800/70 dark:bg-slate-950/30 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-700 dark:focus:ring-slate-50/10"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3">

                  <button
                    type="submit"
                    className="group relative overflow-hidden rounded-full bg-slate-900 dark:bg-slate-100 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 shadow-soft transition btn-shimmer"
                  >
                    <span className="relative z-10">Send message</span>
                    <span className="absolute inset-0 opacity-0 transition group-hover:opacity-100 luxe-gradient" />
                  </button>
                  {error ? (
                    <p id="contact-error" role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {error}
                    </p>
                  ) : null}
                </div>

                {sent ? (
                  <div
                    role="status"
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800/80 dark:bg-slate-900/40"
                  >
                    <p className="text-sm text-slate-700 dark:text-slate-200">
                      Your mail app should open with the message ready to send.{' '}
                      <span className="font-semibold">Didn’t open?</span> Send it from your browser instead:
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={draft.gmail} target="_blank" rel="noopener noreferrer" className={chip}>
                        <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/google/google-original.svg" alt="" className="h-4 w-4" />
                        Open in Gmail
                      </a>
                      <a href={draft.outlook} target="_blank" rel="noopener noreferrer" className={chip}>
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                          <rect x="2" y="5" width="13" height="14" rx="2" fill="#0a64ad" />
                          <text x="8.5" y="15.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">O</text>
                          <path d="M15 8h6.2c.4 0 .8.4.8.8v6.4c0 .4-.4.8-.8.8H15z" fill="#28a8ea" />
                          <path d="M15 9.2l3.6 2.6L22 9.2" fill="none" stroke="#fff" strokeWidth="1" />
                        </svg>
                        Open in Outlook
                      </a>
                      <button type="button" onClick={copyEmail} className={chip}>
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="9" y="9" width="12" height="12" rx="2" />
                          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                        </svg>
                        {copied ? 'Copied!' : 'Copy email address'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </form>
              </MotionReveal>
            </div>
          </div>
        </MotionReveal>
      </div>
    </section>
  );
}

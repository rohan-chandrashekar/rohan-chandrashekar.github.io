import { profile } from '../constants/profile';
import { activities } from '../constants/activities';

// ---------------------------------------------------------------------------
// The AI assistant's knowledge base, generated from profile.ts + activities.ts
// at build time and published as /ai/knowledge.json.
//
//  - `core` is a short always-included summary (so "list his projects" works).
//  - `chunks` are small, self-contained passages. The browser ranks them for
//    each question; the relay sends only the top few to the LLM. The same
//    chunks power the offline "site search" fallback answers.
//
// Edit profile.ts / activities.ts as usual — this file follows automatically.
// ---------------------------------------------------------------------------

export type KnowledgeChunk = {
  id: string;
  kind:
    | 'about'
    | 'experience'
    | 'education'
    | 'publication'
    | 'project'
    | 'builds'
    | 'awards'
    | 'skills'
    | 'community'
    | 'activity'
    | 'recommendation'
    | 'milestones'
    | 'contact';
  title: string;
  url: string; // site path (or external link) to send visitors to
  text: string;
};

export type Knowledge = {
  version: string;
  core: string;
  chunks: KnowledgeChunk[];
};

// Strip emoji / pictographs so passages read cleanly to the model and in UI.
const clean = (s: string) =>
  s
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .trim();

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

const asu = profile.education[0];
const featured = new Set<string>(profile.featuredSlugs as readonly string[]);

const core = clean(`
${profile.name} (${profile.pronoun}). ${profile.heroV2.oneLiner}.
Currently: MS in Computer Science student at Arizona State University (started Spring 2026, ${asu?.notes ?? ''}), seeking internships and full-time roles.
Location: ${profile.location}.
Experience: ${profile.experience.map((e) => `${e.title} at ${e.org} (${e.start} – ${e.end})`).join('; ')}.
Education: ${profile.education.map((e) => `${e.degree} — ${e.school} (${e.when})`).join('; ')}.
Featured (top) projects: ${profile.caseStudies.filter((c) => featured.has(c.slug)).map((c) => c.title).join(', ')}.
Projects (page /projects/<slug>/): ${profile.caseStudies.map((c) => `${c.title} [${c.slug}]`).join(', ')}.
Publications & talks (page /research/): ${profile.research.map((r) => r.title).join('; ')}.
Links: resume ${profile.links.resume}, GitHub ${profile.links.github}, LinkedIn ${profile.links.linkedin}. Contact: the "Say Hi!" form on the home page.
`);

const chunks: KnowledgeChunk[] = [];

chunks.push({
  id: 'about',
  kind: 'about',
  title: 'About Rohan',
  url: '/about/',
  text: clean(
    `${profile.heroV2.oneLiner}. ${profile.hero.paragraphs.join(' ')} Focus areas: ${profile.heroV2.chips.join(', ')}.`
  ),
});

profile.experience.forEach((e, i) =>
  chunks.push({
    id: `exp-${i}-${slugify(e.org)}`,
    kind: 'experience',
    title: `${e.title} — ${e.org}`,
    url: '/about/',
    text: clean(`${e.title} at ${e.org} (${e.team}), ${e.start} – ${e.end}. ${e.highlights.join(' ')}`),
  })
);

profile.education.forEach((e) =>
  chunks.push({
    id: `edu-${slugify(e.school)}`,
    kind: 'education',
    title: `${e.degree} — ${e.school}`,
    url: '/about/',
    text: clean(`${e.degree}${e.notes ? `, ${e.notes}` : ''} at ${e.school} (${e.when}).`),
  })
);

profile.research.forEach((r) =>
  chunks.push({
    id: `pub-${slugify(r.title)}`,
    kind: 'publication',
    title: r.title,
    url: '/research/',
    text: clean(`${r.title}. ${r.summary} Status: ${r.meta.join('; ')}. Topics: ${r.tags.join(', ')}.`),
  })
);

profile.caseStudies.forEach((c) => {
  const s = c.sections;
  const flag = featured.has(c.slug) ? 'Featured flagship project (one of his top projects). ' : '';
  chunks.push({
    id: `proj-${c.slug}`,
    kind: 'project',
    title: c.title,
    url: `/projects/${c.slug}/`,
    text: clean(
      `${flag}${c.title} (${c.when}): ${c.subtitle} ${c.highlight} Overview: ${s.overview} Problem: ${s.problem} Approach: ${s.approach} Impact: ${s.impact} Stack: ${s.stack.join(', ')}. Tags: ${c.tags.join(', ')}.`
    ),
  });
});

chunks.push({
  id: 'other-builds',
  kind: 'builds',
  title: 'Other builds',
  url: '/projects/',
  text: clean(profile.otherBuilds.map((b) => `${b.title}: ${b.subtitle} (${b.tags.join(', ')})`).join(' ')),
});

chunks.push({
  id: 'awards',
  kind: 'awards',
  title: 'Awards & certifications',
  url: '/about/',
  text: clean(
    `${profile.proof.badges.map((b) => `${b.title}: ${b.detail ?? ''}`).join('. ')}. Other credentials and platforms: ${profile.proof.logos
      .map((l) => `${l.name} (${l.note})`)
      .join(', ')}.`
  ),
});

chunks.push({
  id: 'skills',
  kind: 'skills',
  title: 'Skills & technologies',
  url: '/about/',
  text: clean(
    `Skills: ${profile.skills.join(', ')}. Core technologies: ${profile.technologies.join(', ')}. Project stacks also include: ${[
      ...new Set(profile.caseStudies.flatMap((c) => c.sections.stack)),
    ].join(', ')}.`
  ),
});

profile.volunteering
  .filter((v) => v.description)
  .forEach((v) =>
    chunks.push({
      id: `vol-${slugify(v.org)}`,
      kind: 'community',
      title: v.org,
      url: '/activities/',
      text: clean(`${v.org}: ${v.description}`),
    })
  );

activities.forEach((a) =>
  chunks.push({
    id: `act-${a.id}`,
    kind: 'activity',
    title: a.title,
    url: '/activities/',
    text: clean(
      `${a.title} (${a.when}${a.location ? `, ${a.location}` : ''}; ${a.category}). ${a.subtitle ?? ''} ${a.description} ${(a.highlights ?? []).join(' ')}`
    ),
  })
);

profile.recommendations.forEach((r) =>
  chunks.push({
    id: `rec-${slugify(r.name)}`,
    kind: 'recommendation',
    title: `Recommendation from ${r.name}`,
    url: '/about/',
    text: clean(`LinkedIn recommendation from ${r.name} (${r.headline}), ${r.date}: "${r.quote}"`).slice(0, 1400),
  })
);

chunks.push({
  id: 'milestones',
  kind: 'milestones',
  title: 'Timeline of milestones',
  url: '/',
  text: clean(profile.homeSection.highlights.join(' | ')),
});

chunks.push({
  id: 'contact',
  kind: 'contact',
  title: 'Contact & availability',
  url: '/',
  text: clean(
    `Reach Rohan via the "Say Hi!" form on the home page, LinkedIn (${profile.links.linkedin}) or GitHub (${profile.links.github}). Resume: ${profile.links.resume}. He is an MS in Computer Science student at ASU (started Spring 2026) seeking internships and full-time roles.`
  ),
});

// Content hash so clients/relay can tell when the knowledge changed.
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export const knowledge: Knowledge = {
  version: hash(core + JSON.stringify(chunks)),
  core,
  chunks,
};

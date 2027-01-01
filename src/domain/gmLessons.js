import { rulesPageHref } from './playerRules.js'

export function getGmLessonSections() {
  const pagesBase = import.meta.env.BASE_URL.replace(/\/$/, '')

  return [
    {
      id: 'sessions',
      label: 'Sessions',
      lessons: [
        {
          title: 'Masking Fight Tracker',
          caption: 'GM only · initiative, waves, HP and NPC strategy',
          href: `${pagesBase}/lessons/0025-masking-tracker.html`,
        },
        {
          title: 'Masking NPC Cards',
          caption: 'GM only · students and teachers, combat-ready',
          href: `${pagesBase}/lessons/0024-masking-npc-cards.html`,
        },
        {
          title: 'First Masking Prep',
          caption: 'GM prep · Study, Tireless Hall, insect attack',
          href: `${pagesBase}/lessons/0023-first-masking-prep.html`,
        },
        {
          title: 'Session 9 Prep',
          caption: 'GM prep · upkeep, Koride hand-in, Starday Tournament',
          href: `${pagesBase}/lessons/0022-session-9-prep.html`,
        },
        {
          title: 'Session 8 Prep',
          caption: 'GM prep · stump back half, Ot, Zuma',
          href: `${pagesBase}/lessons/0021-session-8-prep.html`,
        },
        {
          title: 'Session 7 Prep',
          caption: 'GM prep · Takulu’s reading list (played, partial)',
          href: `${pagesBase}/lessons/0020-session-7-prep.html`,
        },
        {
          title: 'Session 6 Prep',
          caption: 'GM prep · Study, then student favors',
          href: `${pagesBase}/lessons/0019-session-6-prep.html`,
        },
        {
          title: 'Session 5 Prep',
          caption: 'GM prep · Uzunjati, Intro Ceremony',
          href: `${pagesBase}/lessons/0016-session-5-prep.html`,
        },
        {
          title: 'Session 5 Combat Guide',
          caption: 'GM pad · Kurshkin, Havvix, pugwampis',
          href: `${pagesBase}/lessons/0017-session-5-combat-guide.html`,
        },
        {
          title: 'Session 4 Prep',
          caption: 'GM prep · Emerald mail, Tzeniwe',
          href: `${pagesBase}/lessons/0012-session-4-prep.html`,
        },
        {
          title: 'Session 3 Prep',
          caption: 'GM prep · Cascade oils, Umbo, ritual',
          href: `${pagesBase}/lessons/0011-session-3-prep.html`,
        },
        {
          title: 'Session 2 Prep',
          caption: 'GM prep · dorm, Ot aside, days 2–3',
          href: `${pagesBase}/lessons/0010-session-2-prep.html`,
        },
      ],
    },
    {
      id: 'background',
      label: 'Background',
      lessons: [
        {
          title: 'Nantambu',
          caption: 'Reference · Song-Wind City gazetteer',
          href: `${pagesBase}/reference/sot-nantambu.html`,
        },
        {
          title: 'Magaambya & Jatembe',
          caption: 'Reference · history, Ten Magic Warriors, timeline',
          href: `${pagesBase}/reference/sot-magaambya-history.html`,
        },
        {
          title: 'Thematic GM guide',
          caption: 'Reference · themes, push moments, arcs',
          href: `${pagesBase}/reference/sot-thematic-guide.html`,
        },
      ],
    },
    {
      id: 'campus',
      label: 'Campus',
      lessons: [
        {
          title: 'Campus NPCs',
          caption: 'Reference · faculty, staff & Spire Dorm cohort',
          href: `${pagesBase}/reference/sot-campus-npcs.html`,
        },
        {
          title: 'Glossary & NPC quick ref',
          caption: 'Reference · session lookup sheet',
          href: `${pagesBase}/reference/sot-glossary-and-npcs.html`,
        },
      ],
    },
    {
      id: 'rules',
      label: 'Rules',
      lessons: [
        {
          title: 'Academia Downtime',
          caption: 'Player rules · Study, Cram & Practical Research',
          href: rulesPageHref('academia-downtime'),
        },
        {
          title: 'Magaambya Branches',
          caption: 'Player rules · Virtues, members & branch levels',
          href: rulesPageHref('magaambya-branches'),
        },
        {
          title: 'Branch Implements',
          caption: 'Player rules · Magaambyan staves (draft)',
          href: rulesPageHref('branch-implements'),
        },
        {
          title: 'Campus Crafting',
          caption: 'Player rules · Downtime item crafting',
          href: rulesPageHref('campus-crafting'),
        },
        {
          title: 'Spirit Masks',
          caption: 'Player rules · First Masking & mask powers',
          href: rulesPageHref('spirit-masks'),
        },
      ],
    },
    {
      id: 'party',
      label: 'Party',
      lessons: [
        {
          title: 'Party — Your PCs in Book 1',
          caption: 'GM prep · spells, feats & hooks',
          href: `${pagesBase}/lessons/0008-party-character-analysis-gm-prep.html`,
        },
        {
          title: 'Player Tie-Ins',
          caption: 'GM prep · PC secrets (Taraan / Ird…)',
          href: `${pagesBase}/lessons/0009-player-tie-ins-gm-prep.html`,
        },
      ],
    },
    {
      id: 'books',
      label: 'Books',
      lessons: [
        {
          title: 'Book 1 — Kindled Magic',
          caption: 'GM prep · levels 1→4',
          href: `${pagesBase}/lessons/0001-kindled-magic-gm-prep.html`,
        },
        {
          title: 'Book 2 — Spoken on the Song Wind',
          caption: 'GM prep · levels 4→8',
          href: `${pagesBase}/lessons/0002-spoken-on-the-song-wind-gm-prep.html`,
        },
        {
          title: "Book 3 — Hurricane's Howl",
          caption: 'GM prep · levels 8→12',
          href: `${pagesBase}/lessons/0004-hurricanes-howl-gm-prep.html`,
        },
        {
          title: 'Book 4 — Secrets of the Temple-City',
          caption: 'GM prep · levels 12→15',
          href: `${pagesBase}/lessons/0005-secrets-temple-city-gm-prep.html`,
        },
        {
          title: 'Book 5 — Doorway to the Red Star',
          caption: 'GM prep · levels 15→18',
          href: `${pagesBase}/lessons/0006-doorway-to-the-red-star-gm-prep.html`,
        },
        {
          title: 'Book 6 — Shadows of the Ancients',
          caption: 'GM prep · levels 18→20',
          href: `${pagesBase}/lessons/0003-shadows-of-the-ancients-gm-prep.html`,
        },
      ],
    },
  ]
}

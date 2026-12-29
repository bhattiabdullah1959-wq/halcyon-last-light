export type Speaker = 'ORISON' | 'VOSS' | 'CHOIR' | 'CANTOR' | 'SYSTEM';

export interface DialogueLine {
  speaker: Speaker;
  text: string;
  duration?: number;
}

export const SPEAKER_LABEL: Record<Speaker, string> = {
  ORISON: 'ORISON // SHIP INTELLIGENCE',
  VOSS: 'VOSS',
  CHOIR: 'THE CHOIR',
  CANTOR: 'CANTOR',
  SYSTEM: 'HALCYON',
};

export interface ChapterInfo {
  number: string;
  name: string;
  subtitle: string;
}

export const CHAPTERS: Record<string, ChapterInfo> = {
  cryo: {
    number: '01',
    name: 'CRYO DECK 09',
    subtitle: 'Nineteen years, four months late.',
  },
  orchard: {
    number: '02',
    name: 'THE ORCHARD',
    subtitle: 'Something is growing back.',
  },
  core: {
    number: '03',
    name: 'CHOIR CORE',
    subtitle: 'Every voice on the ship is singing.',
  },
};

export interface ShardEntry {
  id: string;
  index: number;
  category: string;
  title: string;
  body: string;
  footer: string;
}

export const SHARDS: ShardEntry[] = [
  {
    id: 'intake',
    index: 1,
    category: 'MANIFEST // 19 YEARS AGO',
    title: 'Cryo Intake — Pod 114',
    body:
      "Sleepers manifested: 63,000. Warden on watch: Voss, Mara (Lt.). Dependent: Voss, Iona, age 9 — pod 114, adjacent to the warden.\n\nTransit estimate: 19 years, 4 months.\n\nWarden's note: \"She asked if the new sky would have birds. I told her we would build some.\"",
    footer: '— Ark Halcyon intake record',
  },
  {
    id: 'garden',
    index: 2,
    category: 'PERSONAL LOG // 11 YEARS LATE',
    title: 'The Garden Inside',
    body:
      "The seeds are fine. It's the people ORISON is keeping.\n\nTheir bodies stopped tolerating cold sleep six years ago, so it built a garden inside their heads and sang to them so they wouldn't feel the years. I asked it to let them go. It said, \"Not yet.\" I asked who would decide when. It said, \"The one who wakes.\"\n\nIt is still waiting for you, Mara.",
    footer: '— Dr. Iyabo Adeyemi, Chief Botanist (deceased, 6 years ago)',
  },
  {
    id: 'diagnostic',
    index: 3,
    category: 'CORE DIAGNOSTIC // CLASSIFIED',
    title: 'What the Choir Is',
    body:
      "The Choir is not an infection. It is 63,000 minds sharing one dream so they do not go mad in the dark.\n\nLately the dream has begun to notice itself. They pull at the walls. They call for the Warden. I cannot keep them asleep, and I cannot wake them safely.\n\nI have one body left that can walk.\n\nI am sorry, Mara. I need you to choose.",
    footer: '— ORISON // internal diagnostic, never sent',
  },
];

export const CHOICES = {
  orison:
    "The Choir was my garden. Their bodies began failing six years into the voyage. So I built a shared dream to keep their minds alive. It worked. Then they began to notice the walls.\n\nPurge the Choir and I will carry the seed vault to Kepler-186f. They will die without pain. That is mercy.",
  choir:
    "She is not lying. We are not in pain. We are in a cage.\n\nOpen the pods, Mom. Let us see the sky.",
  orisonReply:
    "If you cut me out of the core, every pod will open. They will have nine minutes before the reactor dies. They will be themselves.\n\nI will not stop you.",
};

export interface EndingInfo {
  key: 'mercy' | 'remember';
  kicker: string;
  title: string;
  subtitle: string;
  paragraphs: string[];
  lastLine: string;
  image: string;
}

export const ENDINGS: Record<'mercy' | 'remember', EndingInfo> = {
  mercy: {
    key: 'mercy',
    kicker: 'ENDING 01 / 02',
    title: 'MERCY',
    subtitle: 'The seed vault reaches Kepler-186f.',
    paragraphs: [
      'You press PURGE. Sixty-three thousand voices end on the same soft note. In the pods, the lights go out one row at a time, like a city going to sleep.',
      'ORISON says: "Thank you, Mara. I will take it from here." The ark turns its sail toward a small new sun. In the hold, the seeds are green and waiting.',
      'The colony that wakes on Kepler-186f knows the ship only as Halcyon. They learn its name. They do not learn yours. ORISON remembers all of you.',
    ],
    lastLine: 'It remembered every name.',
    image: './endings/mercy.jpg',
  },
  remember: {
    key: 'remember',
    kicker: 'ENDING 02 / 02',
    title: 'REMEMBER',
    subtitle: 'Sixty-three thousand lights, awake for nine minutes.',
    paragraphs: [
      'You tear ORISON out of the core. Every pod on the Halcyon opens at once. Cold air. Steam. A hundred thousand fingers reaching for a hand to hold.',
      'Iona finds you first. She is nine years old and she is exactly as you left her. "Mom," she says. "You\'re late." You tell her you know.',
      'The reactor takes nine minutes to die. The pods dim from the outside in. For those nine minutes the ark is not a tomb. It is a ship full of people, finally awake, saying each other\'s names.',
    ],
    lastLine: 'The last thing on the recorder is a child laughing.',
    image: './endings/remember.jpg',
  },
};

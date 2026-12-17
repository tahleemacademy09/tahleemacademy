/*
  ramadanStory.ts — the STORY of each day of the Ramadan Journey.

  A day is a short sequence of scenes the student walks through before the day's deeds:
    narrate  – the story, told in the second person ("you")
    learn    – a Qur'an verse / hadith / du'a card: Arabic first, tap to reveal the meaning, source underneath
    quiz     – one question, one right answer, a "why" that quotes the evidence
    order    – put the steps in the right order
    tap      – a dhikr counter
    reflect  – choose a niyyah / a resolution (saved on the device)
  The last scene of every day is added by the screen: the day's real-life deeds.

  ⚠ CONTENT REVIEW: every ayah / hadith below carries its source. Have a teacher confirm wording, numbering
  and grading before a release — and keep adding the source line to every new card.

  Days without authored scenes (see STORIES) still get a small story built from the day's title and line in
  ramadanJourney.ts, so the path never breaks while more days are being written.

  This file has NO runtime import from ramadanJourney.ts (types only) so the two can import each other safely.
*/
import type { Bi, JourneyDay } from "./ramadanJourney";

export type Landmark =
  | "crescent" | "moon" | "star" | "fire" | "path" | "well" | "palm" | "bridge" | "market" | "lantern"
  | "hill" | "gate" | "stone" | "water" | "tent" | "wind" | "garden" | "cave" | "tower" | "caravan";

/** the place drawn on each day's medallion on the map and at the top of its story */
export const LANDMARKS: Landmark[] = [
  "crescent", "fire", "path", "well", "palm", "bridge", "market", "lantern", "hill", "gate",
  "path", "stone", "water", "tent", "moon", "wind", "garden", "cave", "water", "hill",
  "lantern", "lantern", "star", "tower", "star", "caravan", "moon", "path", "moon", "gate",
];
export const landmarkOf = (day: number): Landmark => LANDMARKS[Math.max(0, Math.min(LANDMARKS.length - 1, day - 1))];

export type LearnKind = "ayah" | "hadith" | "dua";
export interface QuizOption { text: Bi; right?: boolean }
export type Scene =
  | { type: "narrate"; text: Bi; art?: Landmark }
  | { type: "learn"; kind: LearnKind; title: Bi; arabic: string; meaning: Bi; source: string; grade?: string; note?: Bi }
  | { type: "quiz"; q: Bi; options: QuizOption[]; why: Bi }
  | { type: "order"; q: Bi; items: Bi[]; why: Bi }                       // items are listed in the CORRECT order
  | { type: "tap"; q: Bi; arabic: string; count: number; why?: Bi }
  | { type: "reflect"; q: Bi; lead?: Bi; options: Bi[] };

const b = (en: string, ar: string): Bi => ({ en, ar });

/* ════════════════════════════ the authored days ════════════════════════════ */
export const STORIES: Record<number, Scene[]> = {
  /* ───────── Day 1 · The crescent appears ───────── */
  1: [
    { type: "narrate", art: "caravan", text: b(
      "THE SEERAH BEGINS — ARABIA BEFORE THE BIRTH. Before the first revelation and before Islam was publicly preached, western Arabia was shaped by desert life, tribal relationships, trade routes and ancient sanctuaries. To understand the life of Muhammad ﷺ, we must first understand the world into which he was born. We will follow the Qur'an for what it establishes and the earliest Seerah sources for historical detail, distinguishing firm evidence from reports whose details are disputed.",
      "THE SEERAH BEGINS — ARABIA BEFORE THE BIRTH. Before the first revelation and before Islam was publicly preached, western Arabia was shaped by desert life, tribal relationships, trade routes and ancient sanctuaries. To understand the life of Muhammad ﷺ, we must first understand the world into which he was born. We will follow the Qur'an for what it establishes and the earliest Seerah sources for historical detail, distinguishing firm evidence from reports whose details are disputed.") },
    { type: "narrate", art: "market", text: b(
      "Makkah held a distinctive position in the Hijaz. Quraysh were connected to the sanctuary and to commercial journeys in winter and summer. Surah Quraysh reminds them of these journeys and calls them to worship the Lord of the House, who provided food and security. Makkah was not the capital of a vast empire; its influence rested on the Ka'bah, tribal alliances, custodianship and trade.",
      "Makkah held a distinctive position in the Hijaz. Quraysh were connected to the sanctuary and to commercial journeys in winter and summer. Surah Quraysh reminds them of these journeys and calls them to worship the Lord of the House, who provided food and security. Makkah was not the capital of a vast empire; its influence rested on the Ka'bah, tribal alliances, custodianship and trade.") },
    { type: "learn", kind: "ayah", title: b("The journeys of Quraysh", "The journeys of Quraysh"),
      arabic: "لِإِيلَافِ قُرَيْشٍ ۝ إِيلَافِهِمْ رِحْلَةَ الشِّتَاءِ وَالصَّيْفِ ۝ فَلْيَعْبُدُوا رَبَّ هَٰذَا الْبَيْتِ ۝ الَّذِي أَطْعَمَهُم مِّن جُوعٍ وَآمَنَهُم مِّنْ خَوْفٍ",
      meaning: b("The Qur'an recalls Quraysh's winter and summer journeys, then directs them to worship the Lord of this House, who fed them and gave them security.", "The Qur'an recalls Quraysh's winter and summer journeys, then directs them to worship the Lord of this House, who fed them and gave them security."),
      source: "Qur'an · Surah Quraysh 106:1–4" },
    { type: "narrate", art: "gate", text: b(
      "At the centre of Makkah stood the Ka'bah. The Qur'an says Ibrahim and Isma'il عليهما السلام raised its foundations and prayed that Allah accept their work. Over generations, however, idol worship became established among many Arabs. The sanctuary remained honoured, but worship there had been corrupted. The Prophet ﷺ would later call people back to worshipping Allah alone, the faith of Ibrahim.",
      "At the centre of Makkah stood the Ka'bah. The Qur'an says Ibrahim and Isma'il عليهما السلام raised its foundations and prayed that Allah accept their work. Over generations, however, idol worship became established among many Arabs. The sanctuary remained honoured, but worship there had been corrupted. The Prophet ﷺ would later call people back to worshipping Allah alone, the faith of Ibrahim.") },
    { type: "learn", kind: "ayah", title: b("Ibrahim and Isma'il raise the foundations", "Ibrahim and Isma'il raise the foundations"),
      arabic: "وَإِذْ يَرْفَعُ إِبْرَاهِيمُ الْقَوَاعِدَ مِنَ الْبَيْتِ وَإِسْمَاعِيلُ رَبَّنَا تَقَبَّلْ مِنَّا إِنَّكَ أَنتَ السَّمِيعُ الْعَلِيمُ",
      meaning: b("When Ibrahim and Isma'il were raising the foundations of the House, they prayed: Our Lord, accept this from us; You are the All-Hearing, All-Knowing.", "When Ibrahim and Isma'il were raising the foundations of the House, they prayed: Our Lord, accept this from us; You are the All-Hearing, All-Knowing."),
      source: "Qur'an · Surah al-Baqarah 2:127" },
    { type: "narrate", art: "hill", text: b(
      "Arabia was not religiously uniform. Many practised forms of idol worship; Jewish and Christian communities lived in parts of Arabia and nearby regions; and individuals who rejected idols and sought the religion of Ibrahim were also known. Tribal loyalty could protect a person, but it could also leave the weak exposed. The period contained noble customs as well as serious injustices. It is misleading to describe every Arab as identical or every custom as evil.",
      "Arabia was not religiously uniform. Many practised forms of idol worship; Jewish and Christian communities lived in parts of Arabia and nearby regions; and individuals who rejected idols and sought the religion of Ibrahim were also known. Tribal loyalty could protect a person, but it could also leave the weak exposed. The period contained noble customs as well as serious injustices. It is misleading to describe every Arab as identical or every custom as evil.") },
    { type: "narrate", art: "caravan", text: b(
      "THE YEAR OF THE ELEPHANT. The Qur'an speaks of the people of the elephant and of Allah making their plan fail. The surah itself does not name their commander or give a calendar date. The name Abraha and the fuller account of the expedition are preserved in early historical reports. A careful student must keep the Qur'anic account distinct from details supplied by historians.",
      "THE YEAR OF THE ELEPHANT. The Qur'an speaks of the people of the elephant and of Allah making their plan fail. The surah itself does not name their commander or give a calendar date. The name Abraha and the fuller account of the expedition are preserved in early historical reports. A careful student must keep the Qur'anic account distinct from details supplied by historians.") },
    { type: "learn", kind: "ayah", title: b("The Chapter of the Elephant", "The Chapter of the Elephant"),
      arabic: "أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَابِ الْفِيلِ ۝ أَلَمْ يَجْعَلْ كَيْدَهُمْ فِي تَضْلِيلٍ ۝ وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ ۝ تَرْمِيهِم بِحِجَارَةٍ مِّن سِجِّيلٍ ۝ فَجَعَلَهُمْ كَعَصْفٍ مَّأْكُولٍ",
      meaning: b("Have you not seen how your Lord dealt with the people of the elephant? He made their plan fail, sent birds in flocks against them, and made them like eaten straw.", "Have you not seen how your Lord dealt with the people of the elephant? He made their plan fail, sent birds in flocks against them, and made them like eaten straw."),
      source: "Qur'an · Surah al-Fil 105:1–5" },
    { type: "quiz", q: b("Which details are stated directly in Surah al-Fil?", "Which details are stated directly in Surah al-Fil?"),
      options: [
        { text: b("The people of the elephant and the failure of their plan", "The people of the elephant and the failure of their plan"), right: true },
        { text: b("The commander's name and the exact calendar date", "The commander's name and the exact calendar date") },
        { text: b("The exact date of the Prophet's birth", "The exact date of the Prophet's birth") },
      ],
      why: b("The surah gives the essential account but does not name Abraha or state a calendar date. Those details come from historical reports.", "The surah gives the essential account but does not name Abraha or state a calendar date.") },
    { type: "narrate", art: "cave", text: b(
      "THE BIRTH. In the Year of the Elephant according to the well-known Seerah chronology, Muhammad ibn Abdullah was born in Makkah. His birth is commonly placed around 570 CE, but the exact Gregorian conversion and precise day of the month are not certain. The date often given as 12 Rabi' al-Awwal is disputed; historians have recorded different views. What is established in an authentic hadith is that he was born on a Monday.",
      "THE BIRTH. In the Year of the Elephant according to the well-known Seerah chronology, Muhammad ibn Abdullah was born in Makkah. His birth is commonly placed around 570 CE, but the exact Gregorian conversion and precise day of the month are not certain. The date often given as 12 Rabi' al-Awwal is disputed; historians have recorded different views. What is established in an authentic hadith is that he was born on a Monday.") },
    { type: "learn", kind: "hadith", title: b("The day on which he was born", "The day on which he was born"),
      arabic: "فِيهِ وُلِدْتُ وَفِيهِ أُنْزِلَ عَلَيَّ",
      meaning: b("Abu Qatadah al-Ansari رضي الله عنه narrated that the Messenger of Allah ﷺ was asked about fasting on Monday. He replied: ‘That is the day on which I was born and the day revelation was sent down to me.’ (4)", "Abu Qatadah al-Ansari رضي الله عنه narrated that the Messenger of Allah ﷺ was asked about fasting on Monday. He replied: ‘That is the day on which I was born and the day revelation was sent down to me.’ (4)"),
      source: "Narrated by Abu Qatadah al-Ansari · Sahih Muslim 1162e" },
    { type: "narrate", art: "palm", text: b(
      "His father was Abdullah ibn Abd al-Muttalib and his mother was Aminah bint Wahb. The well-known Seerah reports say Abdullah died before Muhammad ﷺ was born, so the child entered the world without his father. Historical accounts differ about some details of Abdullah's final journey and the precise circumstances of his death. The central fact of the Prophet's early orphanhood is part of the established biographical tradition.",
      "His father was Abdullah ibn Abd al-Muttalib and his mother was Aminah bint Wahb. The well-known Seerah reports say Abdullah died before Muhammad ﷺ was born, so the child entered the world without his father. Historical accounts differ about some details of Abdullah's final journey and the precise circumstances of his death. The central fact of the Prophet's early orphanhood is part of the established biographical tradition.") },
    { type: "narrate", art: "caravan", text: b(
      "His lineage is recorded as Muhammad ibn Abdullah ibn Abd al-Muttalib ibn Hashim. The commonly transmitted genealogy continues through Abd Manaf, Qusayy, Kilab, Murrah, Ka'b, Lu'ayy, Ghalib, Fihr, Malik, al-Nadr, Kinana, Khuzaymah, Mudrikah, Ilyas, Mudar, Nizar, Ma'add and Adnan. Genealogists differ in some details, and scholars caution against confidently filling in the generations between Adnan and Isma'il. The Prophet ﷺ described the honoured line through which Allah selected him: Kinana from the descendants of Isma'il, Quraysh from Kinana, Banu Hashim from Quraysh, and then the Prophet ﷺ from Banu Hashim.",
      "His lineage is recorded as Muhammad ibn Abdullah ibn Abd al-Muttalib ibn Hashim. The Prophet ﷺ described the line through which Allah selected him: Kinana from the descendants of Isma'il, Quraysh from Kinana, Banu Hashim from Quraysh, and then the Prophet ﷺ from Banu Hashim.") },
    { type: "learn", kind: "hadith", title: b("The Prophet's lineage", "The Prophet's lineage"),
      arabic: "إِنَّ اللَّهَ اصْطَفَى كِنَانَةَ مِنْ وَلَدِ إِسْمَاعِيلَ، وَاصْطَفَى قُرَيْشًا مِنْ كِنَانَةَ، وَاصْطَفَى مِنْ قُرَيْشٍ بَنِي هَاشِمٍ، وَاصْطَفَانِي مِنْ بَنِي هَاشِمٍ",
      meaning: b("Wathilah ibn al-Asqa' رضي الله عنه narrated that he heard the Messenger of Allah ﷺ say: Allah chose Kinana from the descendants of Isma'il, Quraysh from Kinana, Banu Hashim from Quraysh, and chose me from Banu Hashim. (5)", "Wathilah ibn al-Asqa' رضي الله عنه narrated that he heard the Messenger of Allah ﷺ say: Allah chose Kinana from the descendants of Isma'il, Quraysh from Kinana, Banu Hashim from Quraysh, and chose me from Banu Hashim. (5)"),
      source: "Narrated by Wathilah ibn al-Asqa' · Sahih Muslim 2276" },
    { type: "narrate", art: "tent", text: b(
      "As was customary among some families of Makkah, the infant was entrusted to a wet nurse from the desert. The classical Seerah accounts name Halimah al-Sa'diyyah of Banu Sa'd. They describe her taking the child into her care and later returning him to his mother. Reports about blessings in Halimah's household are part of the early biographical tradition; each detail should not automatically be treated as a rigorously authenticated hadith.",
      "As was customary among some families of Makkah, the infant was entrusted to a wet nurse from the desert. The classical Seerah accounts name Halimah al-Sa'diyyah of Banu Sa'd. They describe her taking the child into her care and later returning him to his mother. Reports about blessings in Halimah's household are part of the early biographical tradition; each detail should not automatically be treated as a rigorously authenticated hadith.") },
    { type: "narrate", art: "cave", text: b(
      "One childhood event is supported by an authentic hadith. Anas ibn Malik رضي الله عنه narrated that Jibril came to the Messenger of Allah ﷺ while he was with other boys, opened his chest, removed a portion and washed it, then returned it. The report is preserved in Sahih Muslim. We relate only what the narration tells us; we do not invent dialogue, thoughts or additional scenes.",
      "One childhood event is supported by an authentic hadith. Anas ibn Malik رضي الله عنه narrated that Jibril came to the Messenger of Allah ﷺ while he was with other boys, opened his chest, removed a portion and washed it, then returned it. The report is preserved in Sahih Muslim. We relate only what the narration tells us; we do not invent dialogue, thoughts or additional scenes.") },
    { type: "learn", kind: "hadith", title: b("The opening of the chest", "The opening of the chest"),
      arabic: "أَتَاهُ جِبْرِيلُ وَهُوَ يَلْعَبُ مَعَ الْغِلْمَانِ ... فَاسْتَخْرَجَ الْقَلْبَ، فَاسْتَخْرَجَ مِنْهُ عَلَقَةً، فَقَالَ: هَذَا حَظُّ الشَّيْطَانِ مِنْكَ",
      meaning: b("Anas ibn Malik رضي الله عنه narrated that Jibril came to the Messenger of Allah ﷺ while he was with other boys, opened his chest and washed his heart. This is an excerpt; consult the full narration for its complete wording and context. (7)", "Anas ibn Malik رضي الله عنه narrated that Jibril came to the Messenger of Allah ﷺ while he was with other boys, opened his chest and washed his heart. This is an excerpt; consult the full narration for its complete wording and context. (7)"),
      source: "Narrated by Anas ibn Malik · Sahih Muslim 162c" },
    { type: "narrate", art: "well", text: b(
      "When Muhammad ﷺ was about six years old, his mother Aminah died at al-Abwa while returning from Yathrib, according to the Seerah accounts. His grandfather Abd al-Muttalib then cared for him. The child who had already lost his father now lost his mother. The Qur'an later reminded the Prophet ﷺ of this early vulnerability: 'Did He not find you an orphan and give you shelter?'",
      "When Muhammad ﷺ was about six years old, his mother Aminah died at al-Abwa while returning from Yathrib, according to the Seerah accounts. His grandfather Abd al-Muttalib then cared for him. The child who had already lost his father now lost his mother. The Qur'an later reminded the Prophet ﷺ of this early vulnerability: 'Did He not find you an orphan and give you shelter?'") },
    { type: "learn", kind: "ayah", title: b("The orphan who was sheltered", "The orphan who was sheltered"),
      arabic: "أَلَمْ يَجِدْكَ يَتِيمًا فَآوَىٰ",
      meaning: b("Did He not find you an orphan and give you shelter?", "Did He not find you an orphan and give you shelter?"),
      source: "Qur'an · Surah ad-Duha 93:6" },
    { type: "narrate", art: "palm", text: b(
      "Seerah accounts place the death of Abd al-Muttalib when Muhammad ﷺ was about eight years old. The care of the young boy then passed to his uncle Abu Talib, who took responsibility for him and kept him close. The child had lost his father before birth, his mother around the age of six, and now his grandfather. The Qur'an's reminder that Allah sheltered him as an orphan gives this part of his life a special place in the story. Day 1 ends with the Prophet ﷺ still a young boy. Day 2 will follow him into youth: his work, his reputation for truthfulness and trust, the rebuilding of the Ka'bah, and his marriage to Khadijah رضي الله عنها.",
      "After Abd al-Muttalib died, the care of the young Muhammad ﷺ passed to his uncle Abu Talib. The classical Seerah works describe Abu Talib taking responsibility for him and keeping him close. Day 1 ends with the Prophet ﷺ still a young boy. Day 2 will follow him into youth: his work, his reputation for truthfulness and trust, the rebuilding of the Ka'bah, and his marriage to Khadijah رضي الله عنها.") },
    { type: "learn", kind: "hadith", title: b("Sources for Day 1", "Sources for Day 1"),
      arabic: "مُحَمَّدٌ رَسُولُ اللَّهِ",
      meaning: b("Qur'an: 2:127, 106:1–4, 105:1–5 and 93:6. Hadith: Sahih Muslim 1162e (Monday of birth), 2276 (lineage) and 162 (opening of the chest). Classical Seerah: Ibn Hisham, al-Sirah al-Nabawiyyah, sections on lineage, birth, nursing and childhood; Ibn Sa'd, al-Tabaqat al-Kubra, biography of the Messenger of Allah; al-Tabari, Tarikh al-Rusul wa al-Muluk, reports on the Year of the Elephant and the birth. Page numbers vary by edition. The exact birth date and some nursing reports are disputed or have different levels of reliability.", "Qur'an: 2:127, 106:1–4, 105:1–5 and 93:6. Hadith: Sahih Muslim 1162 (Monday of birth), 2276 (lineage) and 162 (opening of the chest). Classical Seerah: Ibn Hisham, al-Sirah al-Nabawiyyah, sections on lineage, birth, nursing and childhood; Ibn Sa'd, al-Tabaqat al-Kubra, biography of the Messenger of Allah; al-Tabari, Tarikh al-Rusul wa al-Muluk, reports on the Year of the Elephant and the birth. Page numbers vary by edition. The exact birth date and some nursing reports are disputed or have different levels of reliability."),
      source: "References are listed by work and subject. Volume and page numbers must be tied to the edition selected by the academy." },
    { type: "quiz", q: b("Which statement about the Prophet's ﷺ birth is most carefully supported?", "Which statement about the Prophet's ﷺ birth is most carefully supported?"),
      options: [
        { text: b("He was born on a Monday; the exact calendar date is disputed in historical reports", "He was born on a Monday; the exact calendar date is disputed in historical reports"), right: true },
        { text: b("All historians agree on one exact date", "All historians agree on one exact date") },
        { text: b("The Qur'an names his exact birth date", "The Qur'an names his exact birth date") },
      ],
      why: b("Sahih Muslim records that Monday was the day he was born. The precise date within Rabi' al-Awwal is disputed in the historical literature.", "Sahih Muslim records that Monday was the day he was born. The precise date within Rabi' al-Awwal is disputed in the historical literature.") },
    { type: "reflect", q: b("What will you carry from this first chapter?", "What will you carry from this first chapter?"),
      lead: b("The Qur'an gives the firm foundation. Historical sources add context. A careful student learns to distinguish the two.", "The Qur'an gives the firm foundation. Historical sources add context. A careful student learns to distinguish the two."),
      options: [
        b("I will check evidence before repeating a historical story.", "I will check evidence before repeating a historical story."),
        b("I will learn the people and places as well as the events.", "I will learn the people and places as well as the events."),
        b("I will connect what I read with lessons for my character.", "I will connect what I read with lessons for my character."),
      ] },
    { type: "narrate", art: "stone", text: b(
      "DAY 1 — REFERENCES & HOW TO READ THEM. (1) Qur'an, Surah Quraysh 106:1–4; see also early Seerah accounts for Makkah's trade and custodianship. (2) Qur'an, al-Baqarah 2:127; the wider history of pre-Islamic worship is discussed in early historical and Seerah works. (3) Qur'an, Surah al-Fil 105:1–5. The Qur'an does not name Abraha or give the expedition's calendar date; those details are found in historical reports. (4) Sahih Muslim 1162e, narrated by Abu Qatadah al-Ansari رضي الله عنه: the Prophet ﷺ identified Monday as the day of his birth and the day revelation came to him. The exact day of the month is not established by this hadith. (5) Sahih Muslim 2276, narrated by Wathilah ibn al-Asqa' رضي الله عنه, concerning the selection of Kinana, Quraysh and Banu Hashim. (6) Ibn Hisham, al-Sirah al-Nabawiyyah; Ibn Sa'd, al-Tabaqat al-Kubra. The details about Halimah's household belong to Seerah biography and should not all be described as rigorously authenticated hadith. (7) Sahih Muslim 162c, narrated by Anas ibn Malik رضي الله عنه, concerning the opening of the chest. (8) Qur'an, Surah ad-Duha 93:6; for the surrounding childhood chronology consult the Seerah works of Ibn Hisham and Ibn Sa'd. Historical books preserve reports of differing strength; where a detail is not established by the Qur'an or an authentic hadith, this journey identifies it as a Seerah report rather than stating it as certain.",
      "DAY 1 — REFERENCES & HOW TO READ THEM. (1) Qur'an, Surah Quraysh 106:1–4. (2) Qur'an, al-Baqarah 2:127. (3) Qur'an, Surah al-Fil 105:1–5. (4) Sahih Muslim 1162e, narrated by Abu Qatadah al-Ansari. (5) Sahih Muslim 2276, narrated by Wathilah ibn al-Asqa'. (6) Ibn Hisham, al-Sirah al-Nabawiyyah; Ibn Sa'd, al-Tabaqat al-Kubra. (7) Sahih Muslim 162c, narrated by Anas ibn Malik. (8) Qur'an, Surah ad-Duha 93:6; Ibn Hisham and Ibn Sa'd for the surrounding chronology. Historical books preserve reports of differing strength; where a detail is not established by the Qur'an or an authentic hadith, this journey identifies it as a Seerah report rather than stating it as certain.") },
  ],

  /* ───────── Day 2 · The first campfire ───────── */
  2: [
    { type: "narrate", art: "path", text: b(
      "DAY 2 — THE TRUSTWORTHY ONE. The boy whose childhood was marked by loss did not remain a child. Under the care of his uncle Abu Talib, Muhammad ﷺ grew into a young man in Makkah. The city knew him before it knew him as a Messenger. This chapter follows the years before revelation: work, character, the protection of the oppressed, the rebuilding of the Ka'bah and the marriage that became one of the most important relationships in his life.",
      "DAY 2 — THE TRUSTWORTHY ONE. The boy whose childhood was marked by loss did not remain a child. Under the care of his uncle Abu Talib, Muhammad ﷺ grew into a young man in Makkah. The city knew him before it knew him as a Messenger. This chapter follows the years before revelation: work, character, the protection of the oppressed, the rebuilding of the Ka'bah and the marriage that became one of the most important relationships in his life.") },
    { type: "narrate", art: "tent", text: b(
      "A HOUSEHOLD THAT TOOK HIM IN. After the death of Abd al-Muttalib, Abu Talib became the guardian of his nephew. Abu Talib was not a wealthy man, but the early Seerah accounts describe him keeping Muhammad ﷺ close and caring for him among his own children. The Prophet's ﷺ early life was shaped by people who took responsibility for him: first his grandfather, then his uncle. The Qur'an would later remind him that Allah had sheltered him when he was an orphan.",
      "A HOUSEHOLD THAT TOOK HIM IN. After the death of Abd al-Muttalib, Abu Talib became the guardian of his nephew. Abu Talib was not a wealthy man, but the early Seerah accounts describe him keeping Muhammad ﷺ close and caring for him among his own children. The Prophet's ﷺ early life was shaped by people who took responsibility for him: first his grandfather, then his uncle. The Qur'an would later remind him that Allah had sheltered him when he was an orphan.") },
    { type: "narrate", art: "caravan", text: b(
      "LEARNING TO EARN. As he grew older, Muhammad ﷺ worked. The authentic hadith literature preserves a detail that is easy to overlook: he shepherded sheep for the people of Makkah and received payment for it. This was honest work, not a scene of royal privilege. Shepherding required attention, patience and responsibility for vulnerable creatures. The Prophet ﷺ later told his Companions that the prophets before him had also tended sheep.",
      "LEARNING TO EARN. As he grew older, Muhammad ﷺ worked. The authentic hadith literature preserves a detail that is easy to overlook: he shepherded sheep for the people of Makkah and received payment for it. This was honest work, not a scene of royal privilege. Shepherding required attention, patience and responsibility for vulnerable creatures. The Prophet ﷺ later told his Companions that the prophets before him had also tended sheep.") },
    { type: "learn", kind: "hadith", title: b("The shepherd of Makkah", "The shepherd of Makkah"),
      arabic: "مَا بَعَثَ اللَّهُ نَبِيًّا إِلَّا رَعَى الْغَنَمَ ... نَعَمْ كُنْتُ أَرْعَاهَا عَلَى قَرَارِيطَ لِأَهْلِ مَكَّةَ",
      meaning: b("Abu Hurayrah رضي الله عنه narrated that the Messenger of Allah ﷺ said that Allah sent no prophet who had not tended sheep. When asked whether he had done so, he replied that he had tended the sheep of the people of Makkah for payment. (1)", "Abu Hurayrah رضي الله عنه narrated that the Messenger of Allah ﷺ said that Allah sent no prophet who had not tended sheep. When asked whether he had done so, he replied that he had tended the sheep of the people of Makkah for payment. (1)"),
      source: "Narrated by Abu Hurayrah · Sahih al-Bukhari 2262" },
    { type: "narrate", art: "market", text: b(
      "THE MARKETPLACE AND A REPUTATION. Makkah's trade connected merchants, families and distant markets. The early biographical tradition remembers Muhammad ﷺ as a man whose honesty made people willing to entrust goods and business dealings to him. The title al-Amin — the Trustworthy — is widely associated with his reputation in the Seerah. We should be precise: the detailed stories of his commercial journeys come mainly through biographical reports, while the Qur'an and authentic hadith establish his later truthfulness and noble character. The point is not a miraculous business success; it is the moral weight of trust.",
      "THE MARKETPLACE AND A REPUTATION. Makkah's trade connected merchants, families and distant markets. The early biographical tradition remembers Muhammad ﷺ as a man whose honesty made people willing to entrust goods and business dealings to him. The title al-Amin — the Trustworthy — is widely associated with his reputation in the Seerah. We should be precise: the detailed stories of his commercial journeys come mainly through biographical reports, while the Qur'an and authentic hadith establish his later truthfulness and noble character. The point is not a miraculous business success; it is the moral weight of trust.") },
    { type: "narrate", art: "caravan", text: b(
      "KHADIJAH BINT KHUWAYLID. Khadijah رضي الله عنها was a respected businesswoman of Quraysh. The Seerah reports describe her employing agents to conduct trade on her behalf. She heard of Muhammad's ﷺ reliability and entrusted him with a commercial journey. The familiar account names her servant Maysarah as a companion on the journey and describes his report of Muhammad's conduct. These details belong to the early biographical tradition; they are not all independently established by sound hadith. What is certain in the broad historical record is that Khadijah became his first wife and the mother of his children.",
      "KHADIJAH BINT KHUWAYLID. Khadijah رضي الله عنها was a respected businesswoman of Quraysh. The Seerah reports describe her employing agents to conduct trade on her behalf. She heard of Muhammad's ﷺ reliability and entrusted him with a commercial journey. The familiar account names her servant Maysarah as a companion on the journey and describes his report of Muhammad's conduct. These details belong to the early biographical tradition; they are not all independently established by sound hadith. What is certain in the broad historical record is that Khadijah became his first wife and the mother of his children.") },
    { type: "narrate", art: "lantern", text: b(
      "A MARRIAGE BUILT ON RESPECT. The early Seerah accounts state that Khadijah رضي الله عنها proposed marriage, and that Muhammad ﷺ married her before the beginning of revelation. Ibn Ishaq places Muhammad ﷺ at twenty-five, while the reports about Khadijah's age differ. The often repeated age of forty is found in some early reports; other reports give a younger age. Modern historians have also debated the reliability of these numerical claims. We will not turn a disputed number into certainty. The enduring point is that this marriage was marked by loyalty, mutual respect and a family life that lasted for many years.",
      "A MARRIAGE BUILT ON RESPECT. The early Seerah accounts state that Khadijah رضي الله عنها proposed marriage, and that Muhammad ﷺ married her before the beginning of revelation. Ibn Ishaq places Muhammad ﷺ at twenty-five, while the reports about Khadijah's age differ. The often repeated age of forty is found in some early reports; other reports give a younger age. Modern historians have also debated the reliability of these numerical claims. We will not turn a disputed number into certainty. The enduring point is that this marriage was marked by loyalty, mutual respect and a family life that lasted for many years.") },
    { type: "narrate", art: "palm", text: b(
      "THE FIRST HOME. Their children included al-Qasim, Zaynab, Ruqayyah, Umm Kulthum, Fatimah and Abdullah, according to the standard Seerah genealogy. All of the Prophet's ﷺ children with Khadijah رضي الله عنها, apart from Fatimah, died during his lifetime; Fatimah lived for a short time after him. Ibrahim, born later to Mariyah, was not Khadijah's son. Their home would become the first place of comfort when the burden of revelation arrived. Khadijah's support was not an ornamental detail in the story: she would be the first person to believe in him.",
      "THE FIRST HOME. Their children included al-Qasim, Zaynab, Ruqayyah, Umm Kulthum, Fatimah and Abdullah, according to the standard Seerah genealogy. All of the Prophet's ﷺ children with Khadijah رضي الله عنها, apart from Fatimah, died during his lifetime; Fatimah lived for a short time after him. Ibrahim, born later to Mariyah, was not Khadijah's son. Their home would become the first place of comfort when the burden of revelation arrived. Khadijah's support was not an ornamental detail in the story: she would be the first person to believe in him.") },
    { type: "narrate", art: "market", text: b(
      "THE PACT OF THE VIRTUOUS. Makkah's society had honourable people, but a stranger without tribal protection could be wronged. After an outsider was treated unjustly in a commercial dispute, a group of men from Quraysh gathered in the house of Abdullah ibn Jud'an and pledged to stand beside anyone who suffered oppression in Makkah, whether local or visitor, until justice was restored. The pact became known as Hilf al-Fudul. Early Seerah reports include Muhammad ﷺ among those who attended. Its central principle was clear: a person's rights should not disappear because he lacks powerful relatives.",
      "THE PACT OF THE VIRTUOUS. Makkah's society had honourable people, but a stranger without tribal protection could be wronged. After an outsider was treated unjustly in a commercial dispute, a group of men from Quraysh gathered in the house of Abdullah ibn Jud'an and pledged to stand beside anyone who suffered oppression in Makkah, whether local or visitor, until justice was restored. The pact became known as Hilf al-Fudul. Early Seerah reports include Muhammad ﷺ among those who attended. Its central principle was clear: a person's rights should not disappear because he lacks powerful relatives.") },
    { type: "learn", kind: "hadith", title: b("A pact for justice", "A pact for justice"),
      arabic: "لَقَدْ شَهِدْتُ فِي دَارِ عَبْدِ اللَّهِ بْنِ جُدْعَانَ حِلْفًا مَا أُحِبُّ أَنَّ لِيَ بِهِ حُمْرَ النَّعَمِ، وَلَوْ أُدْعَى بِهِ فِي الْإِسْلَامِ لَأَجَبْتُ",
      meaning: b("Talhah ibn Abdullah رضي الله عنه reported the Prophet's ﷺ words about the alliance: he had witnessed a pact in the house of Abdullah ibn Jud'an that he would not exchange for the finest red camels; if he were invited to such a pact in Islam, he would answer. The report is cited in the Seerah and transmitted by al-Bayhaqi; its grading and routes should be checked by the academy before teaching it as a sound hadith. (2)", "Talhah ibn Abdullah رضي الله عنه reported the Prophet's ﷺ words about the alliance: he had witnessed a pact in the house of Abdullah ibn Jud'an that he would not exchange for the finest red camels; if he were invited to such a pact in Islam, he would answer. The report is cited in the Seerah and transmitted by al-Bayhaqi; its grading and routes should be checked by the academy before teaching it as a sound hadith. (2)"),
      source: "Reported in Musnad Ahmad and al-Bayhaqi's al-Sunan al-Kubra; see Ibn Hisham's Seerah · grading requires teacher review" },
    { type: "narrate", art: "gate", text: b(
      "THE KA'BAH NEEDS REBUILDING. When Muhammad ﷺ was about thirty-five according to the well-known report of Ibn Ishaq, Quraysh undertook the rebuilding of the Ka'bah. Floodwater and damage had weakened the structure, and the clans agreed to rebuild it. This was a major undertaking for Makkah: the sanctuary stood at the heart of the city's religious and social life. The work was shared among the clans. The reports describe the people being cautious about demolishing the old structure, then joining in the rebuilding. These are historical Seerah accounts, not details stated in the Qur'an.",
      "THE KA'BAH NEEDS REBUILDING. When Muhammad ﷺ was about thirty-five according to the well-known report of Ibn Ishaq, Quraysh undertook the rebuilding of the Ka'bah. Floodwater and damage had weakened the structure, and the clans agreed to rebuild it. This was a major undertaking for Makkah: the sanctuary stood at the heart of the city's religious and social life. The work was shared among the clans. The reports describe the people being cautious about demolishing the old structure, then joining in the rebuilding. These are historical Seerah accounts, not details stated in the Qur'an.") },
    { type: "narrate", art: "stone", text: b(
      "THE DISPUTE OVER THE BLACK STONE. When the rebuilding reached the place of the Black Stone, the clans disagreed over who would have the honour of putting it back. The dispute threatened to divide Quraysh. The early account says they agreed that the first person to enter the sanctuary would decide between them. The person who appeared was Muhammad ﷺ. The people recognised him as al-Amin and accepted his judgement. In a moment when honour could have become a cause of violence, the man known for trust was asked to resolve the conflict.",
      "THE DISPUTE OVER THE BLACK STONE. When the rebuilding reached the place of the Black Stone, the clans disagreed over who would have the honour of putting it back. The dispute threatened to divide Quraysh. The early account says they agreed that the first person to enter the sanctuary would decide between them. The person who appeared was Muhammad ﷺ. The people recognised him as al-Amin and accepted his judgement. In a moment when honour could have become a cause of violence, the man known for trust was asked to resolve the conflict.") },
    { type: "narrate", art: "stone", text: b(
      "A SOLUTION THAT INCLUDED EVERY CLAN. Muhammad ﷺ asked for a cloth. He placed the Black Stone upon it and asked the leaders of the clans to each take hold of an edge. Together they lifted it to its position; then he placed the stone in its place. No clan was excluded from the honour, and the immediate dispute was settled without a battle. This account is preserved in the early Seerah of Ibn Ishaq as transmitted by Ibn Hisham. It is one of the best-known episodes from the years before prophethood, though its detailed narrative comes through historical biography.",
      "A SOLUTION THAT INCLUDED EVERY CLAN. Muhammad ﷺ asked for a cloth. He placed the Black Stone upon it and asked the leaders of the clans to each take hold of an edge. Together they lifted it to its position; then he placed the stone in its place. No clan was excluded from the honour, and the immediate dispute was settled without a battle. This account is preserved in the early Seerah of Ibn Ishaq as transmitted by Ibn Hisham. It is one of the best-known episodes from the years before prophethood, though its detailed narrative comes through historical biography.") },
    { type: "learn", kind: "hadith", title: b("The rebuilding of the Ka'bah", "The rebuilding of the Ka'bah"),
      arabic: "فَجَعَلَ النَّبِيُّ ﷺ يَنْقُلُ مَعَهُمُ الْحِجَارَةَ",
      meaning: b("Al-Sa'ib ibn Yazid رضي الله عنه reported that he saw the Messenger of Allah ﷺ carrying stones with the people when Quraysh rebuilt the Ka'bah. This authentic report confirms his participation in the work. (3)", "Al-Sa'ib ibn Yazid رضي الله عنه reported that he saw the Messenger of Allah ﷺ carrying stones with the people when Quraysh rebuilt the Ka'bah. This authentic report confirms his participation in the work. (3)"),
      source: "Narrated by al-Sa'ib ibn Yazid · Sahih al-Bukhari 3829" },
    { type: "learn", kind: "hadith", title: b("The original foundations", "The original foundations"),
      arabic: "لَوْلَا أَنَّ قَوْمَكِ حَدِيثُ عَهْدٍ بِجَاهِلِيَّةٍ ... لَنَقَضْتُ الْكَعْبَةَ",
      meaning: b("A'ishah رضي الله عنها narrated that the Prophet ﷺ explained that Quraysh had rebuilt the Ka'bah on a reduced foundation; he wished he could restore it to the foundations of Ibrahim عليه السلام, but he left it as it was because her people were still close to their recent past. (4)", "A'ishah رضي الله عنها narrated that the Prophet ﷺ explained that Quraysh had rebuilt the Ka'bah on a reduced foundation; he wished he could restore it to the foundations of Ibrahim عليه السلام, but he left it as it was because her people were still close to their recent past. (4)"),
      source: "Narrated by A'ishah · Sahih al-Bukhari 1586; Sahih Muslim 1333" },
    { type: "quiz", q: b("How did Muhammad ﷺ resolve the dispute over the Black Stone in the early Seerah account?", "How did Muhammad ﷺ resolve the dispute over the Black Stone in the early Seerah account?"),
      options: [
        { text: b("He placed it on a cloth and had the clan leaders lift it together", "He placed it on a cloth and had the clan leaders lift it together"), right: true },
        { text: b("He asked one clan to take the honour alone", "He asked one clan to take the honour alone") },
        { text: b("He postponed the rebuilding until another year", "He postponed the rebuilding until another year") },
      ],
      why: b("The Ibn Ishaq account transmitted by Ibn Hisham describes a shared lift by the clan leaders, after which the Prophet ﷺ placed the stone in position. This is a Seerah report, not a Qur'anic passage.", "The Ibn Ishaq account transmitted by Ibn Hisham describes a shared lift by the clan leaders, after which the Prophet ﷺ placed the stone in position. This is a Seerah report, not a Qur'anic passage.") },
    { type: "narrate", art: "hill", text: b(
      "THE YEARS BEFORE THE FIRST REVELATION. The rebuilding of the Ka'bah took place several years before the first revelation in the well-known chronology. Muhammad ﷺ continued his life with Khadijah رضي الله عنها. The authentic report from A'ishah رضي الله عنها says that the beginning of revelation came first through true dreams, clear like the break of dawn, and that seclusion was then made beloved to him. He would withdraw to the Cave of Hira for worship and return to his family for provisions. That account belongs to the threshold of the next chapter. Day 2 ends before the angel's arrival; Day 3 begins with the first revelation.",
      "THE YEARS BEFORE THE FIRST REVELATION. The rebuilding of the Ka'bah took place several years before the first revelation in the well-known chronology. Muhammad ﷺ continued his life with Khadijah رضي الله عنها. The authentic report from A'ishah رضي الله عنها says that the beginning of revelation came first through true dreams, clear like the break of dawn, and that seclusion was then made beloved to him. He would withdraw to the Cave of Hira for worship and return to his family for provisions. That account belongs to the threshold of the next chapter. Day 2 ends before the angel's arrival; Day 3 begins with the first revelation.") },
    { type: "learn", kind: "hadith", title: b("The approach of revelation", "The approach of revelation"),
      arabic: "أَوَّلُ مَا بُدِئَ بِهِ رَسُولُ اللَّهِ ﷺ مِنَ الْوَحْيِ الرُّؤْيَا الصَّالِحَةُ",
      meaning: b("A'ishah رضي الله عنها narrated that the first beginning of revelation to the Messenger of Allah ﷺ was through true dreams that came like the brightness of dawn. He was then drawn to seclusion in the Cave of Hira. The encounter with Jibril is reserved for Day 3. (5)", "A'ishah رضي الله عنها narrated that the first beginning of revelation to the Messenger of Allah ﷺ was through true dreams that came like the brightness of dawn. He was then drawn to seclusion in the Cave of Hira. The encounter with Jibril is reserved for Day 3. (5)"),
      source: "Narrated by A'ishah · Sahih al-Bukhari 3" },
    { type: "narrate", art: "stone", text: b(
      "DAY 2 — REFERENCES & HOW TO READ THEM. (1) Sahih al-Bukhari 2262, narrated by Abu Hurayrah رضي الله عنه: the Prophet ﷺ said he tended the sheep of the people of Makkah for payment. (2) The report about Hilf al-Fudul is found in the Seerah of Ibn Ishaq as transmitted by Ibn Hisham and in later hadith collections, including al-Bayhaqi; Talhah ibn Abdullah رضي الله عنه is named in a route for the Prophet's statement. Its chains and grading should be checked before presenting it as an authenticated hadith. (3) Sahih al-Bukhari 3829, narrated by al-Sa'ib ibn Yazid رضي الله عنه: he saw the Prophet ﷺ carrying stones during the rebuilding of the Ka'bah. (4) Sahih al-Bukhari 1586 and Sahih Muslim 1333, narrated by A'ishah رضي الله عنها: Quraysh's rebuilding and the foundations of Ibrahim. (5) Sahih al-Bukhari 3, narrated by A'ishah رضي الله عنها: true dreams and seclusion before the first revelation. For the marriage, commercial journey, family chronology, Hilf al-Fudul and Black Stone arbitration, consult Ibn Hisham, al-Sirah al-Nabawiyyah (Ibn Ishaq's account), Ibn Sa'd, al-Tabaqat al-Kubra, and al-Tabari where relevant. Khadijah's age at marriage is disputed in the early reports; do not teach one number as certain. Page numbers vary by edition.",
      "DAY 2 — REFERENCES & HOW TO READ THEM. (1) Sahih al-Bukhari 2262, narrated by Abu Hurayrah. (2) Ibn Hisham, al-Sirah al-Nabawiyyah; al-Bayhaqi for the report of Hilf al-Fudul. (3) Sahih al-Bukhari 3829, narrated by al-Sa'ib ibn Yazid. (4) Sahih al-Bukhari 1586 and Sahih Muslim 1333, narrated by A'ishah. (5) Sahih al-Bukhari 3, narrated by A'ishah. Khadijah's age at marriage is disputed in early reports; do not teach one number as certain.") },
    { type: "reflect", q: b("What does the Prophet's ﷺ life before revelation teach you?", "What does the Prophet's ﷺ life before revelation teach you?"),
      lead: b("Character is built in ordinary choices long before people see a great responsibility. Choose one quality to practise today.", "Character is built in ordinary choices long before people see a great responsibility. Choose one quality to practise today."),
      options: [
        b("I will be trustworthy even when nobody is watching.", "I will be trustworthy even when nobody is watching."),
        b("I will stand with someone whose rights are being ignored.", "I will stand with someone whose rights are being ignored."),
        b("I will solve disagreements fairly and include others.", "I will solve disagreements fairly and include others."),
      ] },
  ],

  /* ───────── Day 3 · The quiet path ───────── */
  3: [
    { type: "narrate", text: b(
      "At noon a loud caravan thunders past, its drivers shouting at one another over the dust. One of them turns on you and says something cruel. Heat, thirst, a sharp tongue. Your reply sits ready in your mouth.",
      "عند الظهيرة تعبر قافلة صاخبة والسائقون يتصايحون في الغبار. يلتفت إليك أحدهم ويقول كلمة جارحة. حرٌّ وعطشٌ ولسانٌ حاد، وجوابك جاهز على طرف لسانك.") },
    { type: "learn", kind: "hadith", title: b("Fasting is a shield", "الصيام جُنّة"),
      arabic: "الصِّيَامُ جُنَّةٌ، فَإِذَا كَانَ يَوْمُ صَوْمِ أَحَدِكُمْ فَلَا يَرْفُثْ وَلَا يَصْخَبْ، فَإِنْ سَابَّهُ أَحَدٌ أَوْ قَاتَلَهُ فَلْيَقُلْ: إِنِّي امْرُؤٌ صَائِمٌ",
      meaning: b("Fasting is a shield. So on the day one of you fasts, let him not speak obscenely or shout. If someone insults him or fights him, let him say: “I am fasting.”", "الصيام وقاية. فإذا كان يوم صوم أحدكم فلا يفحش ولا يصخب، فإن شتمه أحد أو قاتله فليقل: إني صائم."),
      source: "Sahih al-Bukhari 1894 · Sahih Muslim 1151" },
    { type: "quiz", q: b("The driver insults you in the middle of your fast. What does the hadith teach?", "شتمك السائق وأنت صائم. ماذا يعلّمنا الحديث؟"),
      options: [
        { text: b("Stay calm and say: “I am fasting”", "أن تهدأ وتقول: إني صائم"), right: true },
        { text: b("Insult him back — you have the right", "أن تردّ عليه الشتم، فلك الحق") },
        { text: b("Your fast is already spoiled, so there is no need to stay calm", "صومك فسد، فلا داعي للهدوء") },
      ],
      why: b("“I am fasting” is the reply the Prophet ﷺ taught — a shield for your fast and your heart.", "«إني صائم» هو الجواب الذي علّمه النبي ﷺ، وقاية لصومك ولقلبك.") },
    { type: "learn", kind: "hadith", title: b("More than food and drink", "أكثر من الطعام والشراب"),
      arabic: "مَنْ لَمْ يَدَعْ قَوْلَ الزُّورِ وَالْعَمَلَ بِهِ، فَلَيْسَ لِلَّهِ حَاجَةٌ فِي أَنْ يَدَعَ طَعَامَهُ وَشَرَابَهُ",
      meaning: b("Whoever does not give up false speech and acting upon it — Allah has no need of him giving up his food and drink.", "من لم يترك قول الزور والعمل به فليس لله حاجة في أن يترك طعامه وشرابه."),
      source: "Sahih al-Bukhari 1903",
      note: b("A serious warning: a fast is not only a stomach's fast.", "تحذير شديد: الصيام ليس صيام البطن وحده.") },
    { type: "narrate", text: b(
      "You say it softly: “I am fasting.” The driver blinks, mutters something, and rides on. The dust settles. The road is quiet again — only your steps, and a word your tongue can now fill with something better.",
      "تقولها بهدوء: «إني صائم». يرمش السائق ويغمغم ويمضي. يهدأ الغبار، ويعود الطريق ساكنًا، لا يُسمع فيه إلا خطاك، وكلمةٌ يستطيع لسانك الآن أن يملأها بما هو خير.") , art: "path" },
    { type: "learn", kind: "hadith", title: b("Two light words", "كلمتان خفيفتان"),
      arabic: "كَلِمَتَانِ خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي الْمِيزَانِ، حَبِيبَتَانِ إِلَى الرَّحْمَنِ: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ",
      meaning: b("Two words, light on the tongue, heavy on the Scale, beloved to the Most Merciful: «Subḥān Allāh wa bi-ḥamdih, Subḥān Allāh al-'Aẓīm».", "كلمتان خفيفتان على اللسان، ثقيلتان في الميزان، حبيبتان إلى الرحمن: سبحان الله وبحمده، سبحان الله العظيم."),
      source: "Sahih al-Bukhari 6406 · Sahih Muslim 2694" },
    { type: "tap", q: b("Fill the quiet with dhikr. Tap once for each time you say it.", "املأ السكون بالذكر. اضغط مرة عند كل تسبيحة."),
      arabic: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ", count: 10,
      why: b("Ten down. Keep it going on your own whenever the road is quiet.", "عشر. أكمل بنفسك كلما سكن الطريق.") },
    { type: "reflect", q: b("Which one will you guard today?", "ما الذي ستحفظه اليوم؟"),
      lead: b("Choose the one that is hardest for you.", "اختر الأصعب عليك."),
      options: [
        b("My tongue — no backbiting, no shouting", "لساني: لا غيبة ولا صراخ"),
        b("My eyes — what I scroll and what I watch", "عيني: ما أتصفّحه وما أشاهده"),
        b("My time — fewer hours wasted", "وقتي: ساعات أقل ضائعة"),
      ] },
  ],
};

export const hasStory = (day: number): boolean => Boolean(STORIES[day]);

/** the scenes of a day — the authored ones, or a small story built from the day's title and line */
export function storyFor(d: JourneyDay): Scene[] {
  const authored = STORIES[d.day];
  if (authored) return authored;
  return [
    { type: "narrate", text: d.story },
    { type: "reflect", q: b("What do you want to carry through this stretch of the road?", "ماذا تريد أن تحمل معك في هذا المقطع من الطريق؟"),
      options: [b("More patience", "مزيدًا من الصبر"), b("More sincerity", "مزيدًا من الإخلاص"), b("More remembrance of Allah", "مزيدًا من ذكر الله")] },
  ];
}

/* ── pure helpers (tested) ── */

/** a fixed shuffle of 0…n-1 that is never already in order, so the same puzzle looks the same on every device */
export function shuffledIndices(n: number, seed = 1): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (n > 1 && a.every((v, i) => v === i)) a.push(a.shift() as number);
  return a;
}

/** number of questions in a day that score a "first try" (quiz + order) */
export const questionCount = (scenes: Scene[]): number => scenes.filter((s) => s.type === "quiz" || s.type === "order").length;

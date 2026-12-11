import React, { useMemo, useRef, useState } from "react";
import {
  BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Compass, Flame,
  HandHeart, Headphones, ListChecks, Lock, Moon, Sparkles, Trophy,
} from "lucide-react";

interface QuestTask {
  id: string;
  label: string;
  detail: string;
  xp: number;
}
interface QuestDay {
  day: number;
  arcTitle: string;
  chapterTitle: string;
  story: string;
  milestoneBonusXp?: number;
  milestoneLabel?: string;
  tasks: QuestTask[];
}
type BottomTab = "map" | "story" | "deeds" | "duas" | "rank";

const TOTAL_DAYS = 30;
const PRESETS: Record<number, {
  title: string;
  story: string;
  tasks: Omit<QuestTask, "id">[];
  bonus?: number;
  bonusLabel?: string;
}> = {
  1: {
    title: "The Sighting of the Crescent",
    story: "Dusk settles over the clay rooftops. The town falls silent as eyes scan the western horizon. A sliver of silver light pierces the violet sky, and a murmur of Allahu Akbar ripples across every courtyard.",
    tasks: [
      { label: "Seal the Intention (Niyyah)", detail: "Set your sincere goal for all 30 days.", xp: 30 },
      { label: "First Night Prayer", detail: "Pray Maghrib, Isha, and Taraweeh with presence.", xp: 40 },
      { label: "Tongue of Peace", detail: "Speak only gentle, uplifting words at home.", xp: 30 },
    ],
  },
  2: {
    title: "The Pre-Dawn Lanterns",
    story: "Before sunrise, footsteps echo on the cobblestones. Warm golden light flickers down narrow lanes as you sit before a simple meal of dates and water in quiet brotherhood.",
    tasks: [
      { label: "Blessed Suhoor", detail: "Eat Suhoor with gratitude and make Dua before Fajr.", xp: 35 },
      { label: "Dawn Congregation", detail: "Pray Fajr on time and stay for 10m morning Dhikr.", xp: 40 },
      { label: "Zero Complaints", detail: "Avoid complaining about hunger or fatigue all day.", xp: 25 },
    ],
  },
  3: {
    title: "The Stranger at the Oasis",
    story: "Near sunset, a weary traveler arrives at the courtyard with an empty waterskin. Hands reach out with cool water, dates, and warm food—turning a stranger into family.",
    tasks: [
      { label: "Read Story: The Stranger in the Oasis", detail: "Complete today's narrative chapter.", xp: 30 },
      { label: "Pray Dhuhr & Tasbeeh (10 mins)", detail: "Perform calm obligatory prayer and Dhikr.", xp: 40 },
      { label: "Act of Kindness: Share Food/Dates", detail: "Share Iftar food, dates, or water with someone.", xp: 30 },
    ],
  },
  10: {
    title: "Crossing the Gate of Mercy",
    story: "Ten stone steps behind you, a carved archway glows with emerald and gold lanterns. You cross the first third of Ramadan—the ten days of Mercy—stepping toward deeper devotion.",
    tasks: [
      { label: "Dua for Mercy", detail: "Ask Allah for mercy for yourself, parents, and loved ones.", xp: 40 },
      { label: "Milestone Charity", detail: "Give a special Day-10 Sadaqah.", xp: 35 },
      { label: "Daily Quran Portion", detail: "Complete today's Quran reading on schedule.", xp: 25 },
    ],
    bonus: 50,
    bonusLabel: "Gate of Mercy Bonus",
  },
  20: {
    title: "Crossing the Gate of Forgiveness",
    story: "Twenty pedestals glow along the path. You stand before the Gate of Forgiveness, laying down past regrets and forgiving old hurts before entering the sacred final ten nights.",
    tasks: [
      { label: "Dua of Pardon", detail: "Repeat the forgiveness supplication throughout the day.", xp: 40 },
      { label: "Clean Slate", detail: "Seek forgiveness from anyone you may have wronged.", xp: 35 },
      { label: "Prepare for the Last Ten", detail: "Clear distractions for the final ten nights.", xp: 25 },
    ],
    bonus: 50,
    bonusLabel: "Gate of Forgiveness Bonus",
  },
  30: {
    title: "The Summit Mosque & Eid Al-Fitr",
    story: "You reach the final pedestal at the top of the hill. All 30 lanterns blaze behind you as morning light floods the Grand Mosque—not as an ending, but as a new beginning.",
    tasks: [
      { label: "Eid Morning Sunnah", detail: "Follow morning Sunnahs and attend Eid prayer.", xp: 40 },
      { label: "Spread Joy & Salam", detail: "Greet family, neighbors, and community warmly.", xp: 35 },
      { label: "Day 1 of Your New Self", detail: "Practice your post-Ramadan habit today.", xp: 25 },
    ],
    bonus: 50,
    bonusLabel: "Grand Journey Bonus",
  },
};

function buildThirtyDays(): QuestDay[] {
  return Array.from({ length: TOTAL_DAYS }, (_, index) => {
    const day = index + 1;
    const arcTitle = day <= 10 ? "Chapter 1: The Crescent Dawn" : day <= 20 ? "Chapter 2: Valley of Forgiveness" : "Chapter 3: Summit of Light";
    const preset = PRESETS[day];
    if (preset) {
      return {
        day, arcTitle, chapterTitle: preset.title, story: preset.story,
        milestoneBonusXp: preset.bonus, milestoneLabel: preset.bonusLabel,
        tasks: preset.tasks.map((task, i) => ({ ...task, id: "d" + day + "-t" + (i + 1) })),
      };
    }
    return {
      day,
      arcTitle,
      chapterTitle: "Step " + day + " on the Lantern Trail",
      story: day <= 10
        ? "Along the twilight stone lane, you guard your words, notice quiet needs around you, and keep your intention steady."
        : day <= 20
          ? "Higher in the hills, steady endurance replaces novelty as you let go of resentment and deepen reflection."
          : "In the quiet final nights, every prayer and act of generosity draws you closer to the summit.",
      tasks: [
        { id: "d" + day + "-t1", label: "Daily Story & Reflection (Day " + day + ")", detail: "Read today's scene and apply one character lesson.", xp: 30 },
        { id: "d" + day + "-t2", label: "Obligatory Prayer & Quran Portion", detail: "Pray on time with focus and read today's Quran target.", xp: 40 },
        { id: "d" + day + "-t3", label: "Silent Kindness or Dhikr", detail: "Perform a quiet good deed or evening remembrance.", xp: 30 },
      ],
    };
  });
}

export default function AdminRamadanQuestExperience() {
  const days = useMemo(buildThirtyDays, []);
  const unlockedUpToDay = 3;
  const streakDays = 3;
  const [selectedDay, setSelectedDay] = useState(3);
  const [activeTab, setActiveTab] = useState<BottomTab>("map");
  const [completedTaskIds, setCompletedTaskIds] = useState<Record<string, boolean>>({
    "d1-t1": true, "d1-t2": true, "d1-t3": true,
    "d2-t1": true, "d2-t2": true, "d2-t3": true, "d3-t1": true,
  });
  const [audioBonusClaimed, setAudioBonusClaimed] = useState<Record<number, boolean>>({});
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);
  const currentQuest = days[selectedDay - 1];
  const isDayLocked = selectedDay > unlockedUpToDay;

  const totalXp = useMemo(() => {
    let xp = 0;
    days.forEach((day) => {
      const allDone = day.tasks.every((task) => completedTaskIds[task.id]);
      day.tasks.forEach((task) => { if (completedTaskIds[task.id]) xp += task.xp; });
      if (allDone && day.milestoneBonusXp) xp += day.milestoneBonusXp;
      if (audioBonusClaimed[day.day]) xp += 10;
    });
    return xp + (streakDays > 0 ? 50 : 0);
  }, [days, completedTaskIds, audioBonusClaimed]);

  const completedTasksCount = currentQuest.tasks.filter((task) => completedTaskIds[task.id]).length;
  const dayEarnedXp = currentQuest.tasks.reduce((sum, task) => completedTaskIds[task.id] ? sum + task.xp : sum, 0) + (audioBonusClaimed[currentQuest.day] ? 10 : 0);
  const progressPercent = Math.round((completedTasksCount / currentQuest.tasks.length) * 100);

  const goToDay = (targetDay: number) => {
    const day = Math.min(Math.max(targetDay, 1), TOTAL_DAYS);
    setSelectedDay(day);
    setLockedNotice(day > unlockedUpToDay ? "Day " + day + " is locked. Complete previous days & wait for daily unlock." : null);
  };
  const toggleTask = (taskId: string) => {
    if (isDayLocked) {
      setLockedNotice("Day " + selectedDay + " is locked until unlocked.");
      return;
    }
    setCompletedTaskIds((previous) => ({ ...previous, [taskId]: !previous[taskId] }));
  };
  const handleTouchStart = (event: React.TouchEvent) => { touchStartX.current = event.touches[0].clientX; };
  const handleTouchEnd = (event: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 45) goToDay(selectedDay + (delta < 0 ? 1 : -1));
  };

  const tabs: { id: BottomTab; label: string; icon: typeof Compass }[] = [
    { id: "map", label: "Journey Map", icon: Compass },
    { id: "story", label: "Story Reader", icon: BookOpen },
    { id: "deeds", label: "My Deeds", icon: ListChecks },
    { id: "duas", label: "Duas & Dhikr", icon: HandHeart },
    { id: "rank", label: "Leaderboard", icon: Trophy },
  ];

  return (
    <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}
      className="relative mx-auto flex min-h-[680px] h-dvh max-h-[900px] w-full max-w-md flex-col overflow-hidden select-none bg-[#0b1626] text-amber-50">
      <header className="shrink-0 border-b border-amber-400/20 bg-[#0d1b2e]/95 px-3.5 pt-2.5 pb-2">
        <div className="text-center">
          <h1 className="font-serif text-base font-bold tracking-wide text-amber-200">RAMADAN: THE 30-DAY QUEST</h1>
          <p className="text-[11px] text-amber-100/75">{currentQuest.arcTitle} • Day {selectedDay} of {TOTAL_DAYS}</p>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-amber-300/20 bg-slate-900/80 px-2.5 py-1">
            <Moon className="h-3.5 w-3.5 text-amber-300" />
            <div className="leading-tight"><div className="text-xs font-semibold text-amber-100">Preview Student</div><div className="text-[10px] text-amber-200/70">{totalXp.toLocaleString()} / 3,150 Total XP</div></div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200"><Flame className="h-3.5 w-3.5 text-amber-400" /><span>Streak: {streakDays} Days (+50 XP)</span></div>
        </div>
        <div className="mt-2 flex items-center justify-between rounded-full border border-amber-300/20 bg-slate-950/70 px-2 py-1 text-xs">
          <button type="button" onClick={() => goToDay(selectedDay - 1)} disabled={selectedDay === 1} aria-label="Previous Day" className="rounded-full px-2 py-0.5 text-amber-200 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <div className="flex items-center gap-1.5 font-medium text-amber-100"><span>Day {selectedDay}</span><span className="text-amber-300/50">•</span><span className="text-[11px] text-amber-300">Swiping Mode</span>{isDayLocked && <Lock className="h-3 w-3 text-amber-400" />}</div>
          <button type="button" onClick={() => goToDay(selectedDay + 1)} disabled={selectedDay === TOTAL_DAYS} aria-label="Next Day" className="rounded-full px-2 py-0.5 text-amber-200 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden px-3.5 py-2">
        <div className="relative flex h-28 shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-amber-400/25 bg-gradient-to-b from-[#162844] via-[#1b2b3d] to-[#1d1914] p-2.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="rounded border border-emerald-500/30 bg-emerald-950/90 px-2 py-0.5 font-semibold text-emerald-300">DAY 1-{Math.max(1, unlockedUpToDay - 1)} • UNLOCKED</span>
            <span className="rounded border border-amber-400/30 bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-200">DAY 30: EID (+50 XP)</span>
          </div>
          <div className="my-auto flex items-center justify-between gap-1">
            {[selectedDay - 2, selectedDay - 1, selectedDay, selectedDay + 1, selectedDay + 2].map((day) => Math.min(TOTAL_DAYS, Math.max(1, day))).filter((day, index, list) => list.indexOf(day) === index).map((day) => {
              const locked = day > unlockedUpToDay;
              const active = day === selectedDay;
              const done = days[day - 1].tasks.every((task) => completedTaskIds[task.id]);
              return <button key={day} type="button" onClick={() => goToDay(day)} className={"flex flex-1 flex-col items-center justify-center rounded-lg border py-1.5 text-[11px] font-bold transition " + (active ? "border-amber-300 bg-amber-500/25 text-amber-100 shadow-sm" : locked ? "border-slate-700/80 bg-slate-900/75 text-slate-400" : "border-emerald-500/40 bg-emerald-950/60 text-emerald-200")}>
                <span className="flex items-center gap-0.5">{locked ? <Lock className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}{String(day).padStart(2, "0")}</span>
                <span className="text-[9px] font-normal opacity-80">{locked ? "Locked" : done ? "Done" : "Active"}</span>
              </button>;
            })}
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-amber-200/80"><span className="truncate">{lockedNotice || (isDayLocked ? "Day " + selectedDay + " • Locked" : "Day " + selectedDay + " • Active Story (+100 XP)")}</span><span className="shrink-0 font-medium text-amber-300">&lt; SWIPE FOR TODAY'S STORY &amp; TASKS &gt;</span></div>
        </div>

        <section className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-xl border border-amber-400/25 bg-[#121e31]/95 p-2.5">
          <div className="shrink-0">
            <div className="flex items-center justify-between gap-2"><h2 className="truncate text-xs font-bold uppercase tracking-wider text-amber-300">DAY {selectedDay} • {currentQuest.chapterTitle}</h2><span className="shrink-0 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">{dayEarnedXp} / 100 XP</span></div>
            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-amber-100/85">{currentQuest.story}</p>
          </div>
          <div className="my-1.5 flex min-h-0 flex-1 flex-col justify-center gap-1.5 overflow-hidden">
            {currentQuest.tasks.map((task) => {
              const checked = !!completedTaskIds[task.id];
              return <button key={task.id} type="button" onClick={() => toggleTask(task.id)} className={"flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition " + (checked ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-100" : isDayLocked ? "border-slate-800 bg-slate-900/50 text-slate-500" : "border-amber-300/20 bg-slate-900/75 text-amber-50 hover:border-amber-300/40")}>
                <div className="min-w-0 flex-1"><div className="truncate text-[11px] font-semibold">{task.label}</div><div className="truncate text-[10px] opacity-75">{task.detail}</div></div>
                <div className="flex shrink-0 items-center gap-1.5"><span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">+{task.xp} XP</span><span className={"rounded px-1.5 py-0.5 text-[10px] font-semibold " + (checked ? "bg-emerald-500/25 text-emerald-300" : "bg-slate-800 text-amber-100/80")}>{checked ? "✓ Done" : isDayLocked ? "Locked" : "Complete"}</span></div>
              </button>;
            })}
          </div>
          <div className="shrink-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px] text-amber-200/80"><span>Day {selectedDay} Progress: {completedTasksCount} of {currentQuest.tasks.length} Tasks Done ({progressPercent}%)</span>{currentQuest.milestoneBonusXp && <span className="shrink-0 font-semibold text-amber-300">+{currentQuest.milestoneBonusXp} XP Bonus</span>}</div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all" style={{ width: progressPercent + "%" }} /></div>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => { const next = currentQuest.tasks.find((task) => !completedTaskIds[task.id]); if (next) toggleTask(next.id); }} disabled={isDayLocked || completedTasksCount === currentQuest.tasks.length} className="flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-40"><CheckCircle2 className="h-3.5 w-3.5" /><span>{completedTasksCount === currentQuest.tasks.length ? "Day Completed" : "Complete Next Deed"}</span></button>
              <button type="button" onClick={() => { if (!isDayLocked) setAudioBonusClaimed((previous) => ({ ...previous, [selectedDay]: true })); else setLockedNotice("Day " + selectedDay + " audio unlocks with the day."); }} className="flex items-center justify-center gap-1 rounded-lg border border-amber-300/25 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200"><Headphones className="h-3.5 w-3.5 text-amber-300" /><span>{audioBonusClaimed[selectedDay] ? "Audio Heard (+10 XP)" : "Listen Audio (+10 XP)"}</span></button>
            </div>
          </div>
        </section>

        <div className="flex shrink-0 items-center justify-between gap-1 rounded-lg border border-amber-300/15 bg-slate-950/75 px-2 py-1 text-[10px]">
          <span className="text-amber-200/70">Day</span><div className="flex items-center gap-1 overflow-hidden">{[1, 2, 3, 4, 5, 6, 10, 20, 30].map((day) => <button key={day} type="button" onClick={() => goToDay(day)} className={"h-5 min-w-5 rounded px-1 font-semibold " + (selectedDay === day ? "bg-amber-400 text-slate-950" : day > unlockedUpToDay ? "text-slate-500" : "text-amber-100/80 hover:bg-slate-800")}>{day}</button>)}</div><span className="font-semibold text-amber-300">{selectedDay}/30</span>
        </div>
      </main>

      <nav aria-label="Ramadan Quest navigation" className="grid shrink-0 grid-cols-5 border-t border-amber-400/20 bg-[#0a1320] py-1.5 text-[10px]">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined} className={"flex min-w-0 flex-col items-center justify-center gap-0.5 " + (activeTab === id ? "font-semibold text-amber-300" : "text-slate-400")}><Icon className="h-4 w-4" /><span className="truncate">{label}</span></button>)}
      </nav>
      <div className="bg-[#0a1320] pb-1 text-center text-[9px] text-slate-500">Admin preview only · Student access is not enabled</div>
    </div>
  );
}

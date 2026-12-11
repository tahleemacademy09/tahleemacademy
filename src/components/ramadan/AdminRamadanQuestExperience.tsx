import React, { useState } from "react";
import {
  BookOpen, Compass, HandHeart, Headphones, ListChecks, Lock, Moon,
  Sparkles, Trophy,
} from "lucide-react";

type NavTab = "map" | "story" | "deeds" | "duas" | "leaderboard";

interface QuestScreenProps {
  playerName?: string;
  currentDay?: number;
  unlockedUpToDay?: number;
  streakDays?: number;
  completedDeeds?: number;
  totalDeeds?: number;
  pathwayBgUrl?: string;
  onEnterStoryAndDeeds?: (day: number) => void;
  onStartAudioStory?: (day: number) => void;
}

export default function AdminRamadanQuestExperience({
  playerName = "Preview Student",
  currentDay = 3,
  unlockedUpToDay = 3,
  streakDays = 3,
  completedDeeds = 1,
  totalDeeds = 3,
  pathwayBgUrl,
  onEnterStoryAndDeeds,
  onStartAudioStory,
}: QuestScreenProps) {
  const [activeTab, setActiveTab] = useState<NavTab>("map");
  const [selectedDay, setSelectedDay] = useState(currentDay);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const progressPct = Math.max(0, Math.min(100, Math.round((completedDeeds / Math.max(1, totalDeeds)) * 100)));

  const handleLockedPress = (dayNum: number, hint: string) => {
    setSelectedDay(dayNum);
    setStatusNote("Day " + dayNum + " is locked — " + hint + ".");
  };

  const handleActivePress = (dayNum: number) => {
    if (dayNum > unlockedUpToDay) {
      handleLockedPress(dayNum, "complete the previous days to unlock this chapter");
      return;
    }
    setSelectedDay(dayNum);
    setStatusNote(null);
    onEnterStoryAndDeeds?.(dayNum);
  };

  const tabs: { id: NavTab; label: string; icon: typeof Compass }[] = [
    { id: "map", label: "Journey Map", icon: Compass },
    { id: "story", label: "Story Reader", icon: BookOpen },
    { id: "deeds", label: "My Deeds", icon: ListChecks },
    { id: "duas", label: "Duas & Dhikr", icon: HandHeart },
    { id: "leaderboard", label: "Leaderboard", icon: Trophy },
  ];

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-hidden bg-[#08121e] text-amber-50 shadow-2xl">
      <header className="border-b border-amber-200/15 bg-[#0b1726] px-4 pb-3 pt-4 text-center">
        <h1 className="font-serif text-lg font-bold tracking-wider text-[#f3dca2]">RAMADAN: THE 30-DAY QUEST</h1>
        <p className="mt-0.5 text-xs text-amber-100/80">
          {selectedDay <= 10 ? "Chapter 1: The Crescent Dawn" : selectedDay <= 20 ? "Chapter 2: Valley of Forgiveness" : "Chapter 3: Summit of Light"} • Day {selectedDay} of 30
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 text-left">
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/20 bg-[#102033]/90 px-3 py-1.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-amber-300/40 bg-amber-950/70 text-amber-200"><Moon className="h-4 w-4" /></div>
            <div className="leading-tight">
              <div className="text-xs font-semibold text-amber-50">{playerName}</div>
              <div className="text-[11px] text-amber-200/75">{unlockedUpToDay} / 30 Days Accomplished</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-300/35 bg-gradient-to-b from-[#2b2216] to-[#191510] px-3 py-2 text-xs font-semibold text-[#f5dc9e] shadow-inner">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" /><span>Streak: {streakDays} Days</span>
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 flex-col justify-between overflow-hidden bg-gradient-to-b from-[#162942] via-[#282623] to-[#1b1510] px-3 py-3">
        {pathwayBgUrl && <img src={pathwayBgUrl} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45" />}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b192c]/65 via-transparent to-[#090d14]/80" />

        <div className="relative z-10 flex flex-col items-center pt-1">
          <button type="button" onClick={() => handleLockedPress(30, "unlocks on Day 30")} className="rounded-lg border border-amber-300/45 bg-[#191c24]/90 px-3.5 py-1 text-center shadow-md backdrop-blur-sm">
            <div className="text-[11px] font-bold tracking-wide text-[#f6df9e]">DAY 30: EID CELEBRATION</div>
            <div className="text-[9px] font-semibold tracking-widest text-amber-200/80">THE FINAL TRIUMPH</div>
          </button>

          <div className="mt-2 grid w-full max-w-[260px] grid-cols-3 items-center justify-items-center gap-y-2 text-[10px]">
            {[7, 8, 9].map((day) => (
              <button key={day} type="button" onClick={() => handleLockedPress(day, "unlocks on Day " + day)} className="flex flex-col items-center text-amber-100/85">
                <span className="flex h-6 w-6 items-center justify-center rounded-t-full border border-amber-200/40 bg-slate-800/85 text-[9px] font-bold">{String(day).padStart(2, "0")}</span>
                <span className="mt-0.5 rounded bg-black/55 px-1.5 py-0.5 font-medium">Day {day}</span>
              </button>
            ))}
            {[6].map((day) => (
              <button key={day} type="button" onClick={() => handleLockedPress(day, "unlocks on Day " + day)} className="col-start-2 flex flex-col items-center text-amber-100/85">
                <span className="flex h-6 w-6 items-center justify-center rounded-t-full border border-amber-200/40 bg-slate-800/85 text-[9px] font-bold">06</span>
                <span className="mt-0.5 rounded bg-black/55 px-1.5 py-0.5 font-medium">Day 6</span>
              </button>
            ))}
          </div>

          <div className="mt-2 flex w-full max-w-[300px] items-center justify-between px-4">
            <button type="button" onClick={() => handleLockedPress(4, "unlocks tomorrow")} className="flex flex-col items-center text-[10px] text-amber-100/90">
              <span className="flex h-7 w-7 items-center justify-center rounded-t-full border border-amber-200/45 bg-slate-800/90 text-[10px] font-bold">04</span>
              <span className="mt-0.5 rounded border border-white/10 bg-black/60 px-2 py-0.5 font-semibold">Day 4</span>
            </button>
            <button type="button" onClick={() => handleLockedPress(5, "unlocks in 2 days")} className="flex flex-col items-center text-[10px] text-amber-100/90">
              <span className="flex h-7 w-7 items-center justify-center rounded-t-full border border-amber-200/45 bg-slate-800/90 text-[10px] font-bold">05</span>
              <span className="mt-0.5 rounded border border-white/10 bg-black/60 px-2 py-0.5 font-semibold">Day 5</span>
            </button>
          </div>

          <button type="button" onClick={() => handleLockedPress(4, "unlocks tomorrow")} className="mt-2 flex flex-col items-center text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-400/40 bg-slate-700/90 text-slate-200 shadow-lg"><Lock className="h-5 w-5" /></div>
            <span className="mt-1.5 rounded border border-white/15 bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-100">DAY 4 • LOCKED</span>
            <span className="mt-0.5 text-[11px] font-semibold text-amber-50 drop-shadow">Chapter 4: Gathering at Sunset</span>
            <span className="text-[10px] text-amber-200/80">(Unlocks Tomorrow)</span>
          </button>
        </div>

        <div className="relative z-10 my-2 flex items-center justify-between px-1">
          <button type="button" onClick={() => { setSelectedDay(1); setStatusNote(null); }} className="flex flex-col items-start text-left">
            <div className="ml-5 flex h-12 w-10 items-center justify-center rounded-xl border border-emerald-300/50 bg-gradient-to-b from-emerald-500/85 to-emerald-900/90 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(16,185,129,0.45)]">01</div>
            <span className="mt-1 inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-950/90 px-2 py-0.5 text-[10px] font-bold text-emerald-200">DAY 1 • COMPLETED <span className="text-amber-300">★</span></span>
            <span className="mt-0.5 text-[11px] font-medium text-amber-50/90 drop-shadow">The Dawn of Intent</span>
          </button>
          <button type="button" onClick={() => { setSelectedDay(2); setStatusNote(null); }} className="flex flex-col items-end text-right">
            <div className="mr-5 flex h-12 w-10 items-center justify-center rounded-xl border border-emerald-300/50 bg-gradient-to-b from-emerald-500/85 to-emerald-900/90 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(16,185,129,0.45)]">02</div>
            <span className="mt-1 rounded border border-emerald-400/35 bg-emerald-950/90 px-2 py-0.5 text-[10px] font-bold text-emerald-200">DAY 2 • COMPLETED</span>
            <span className="mt-0.5 text-[11px] font-medium text-amber-50/90 drop-shadow">Chapter 2: Sighting the Crescent</span>
          </button>
        </div>

        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="relative flex h-16 w-28 items-center justify-center rounded-full border border-amber-300/70 bg-amber-400/20 shadow-[0_0_32px_rgba(251,191,36,0.55)]">
            <div className="flex h-11 w-10 items-center justify-center rounded-lg border border-amber-200/80 bg-gradient-to-b from-amber-300/90 to-amber-700/95 text-xs font-black text-slate-950 shadow">{String(currentDay).padStart(2, "0")}</div>
          </div>
          <span className="mt-1 rounded border border-amber-300/40 bg-[#1b1814]/95 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#f7df9c]">DAY {currentDay} • ACTIVE STORY</span>
          <div className="mt-0.5 text-xs font-semibold text-amber-50 drop-shadow">Chapter 3: The Stranger in the Oasis</div>
          <button type="button" onClick={() => handleActivePress(currentDay)} className="mt-2 rounded-lg border border-amber-200/70 bg-gradient-to-b from-[#e8c373] via-[#cfa049] to-[#9e7328] px-4 py-2 text-[11px] font-extrabold tracking-wide text-[#1a1206] shadow-[0_4px_16px_rgba(0,0,0,0.5)] active:scale-[0.99]">
            ENTER DAY {currentDay} STORY &amp; DEEDS
          </button>
          {statusNote && <p role="status" className="mt-1.5 rounded bg-slate-950/85 px-2.5 py-0.5 text-[10px] text-amber-200">{statusNote}</p>}
        </div>

        <section className="relative z-10 mt-3 rounded-2xl border border-amber-200/20 bg-[#121a26]/90 p-3 backdrop-blur-md">
          <div className="flex items-center justify-between text-xs text-amber-100/90"><span>Story Quest Progress: {completedDeeds} of {totalDeeds} Deeds Completed ({progressPct}%)</span></div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800/90"><div className="h-full rounded-full bg-gradient-to-r from-[#d4a349] to-[#f5d78c] transition-all duration-300" style={{ width: progressPct + "%" }} /></div>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => handleActivePress(selectedDay)} className="rounded-lg border border-amber-200/60 bg-gradient-to-b from-[#e6bf6e] to-[#b58734] px-3 py-2 text-[11px] font-extrabold tracking-wide text-[#191105] shadow active:scale-[0.99]">CONTINUE STORY &amp; DEEDS</button>
            <button type="button" onClick={() => onStartAudioStory?.(selectedDay)} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#1b2432]/95 px-3 py-2 text-[11px] font-semibold text-amber-50 hover:border-amber-300/40 active:scale-[0.99]"><span>Start Audio Story</span><Headphones className="h-3.5 w-3.5 text-amber-200" /></button>
          </div>
        </section>
      </main>

      <nav aria-label="Ramadan Quest navigation" className="grid grid-cols-5 border-t border-white/10 bg-[#08101b] text-[10px]">
        {tabs.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={isActive ? "page" : undefined} className={"relative flex min-w-0 flex-col items-center justify-center gap-1 py-2.5 transition " + (isActive ? "font-semibold text-[#f3dca2]" : "text-slate-400 hover:text-amber-100/80")}>
            {isActive && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#f3dca2]" />}
            <Icon className="h-4 w-4" /><span className="truncate">{label}</span>
          </button>;
        })}
      </nav>
      <div className="bg-[#08101b] pb-1 text-center text-[9px] text-slate-500">Admin preview only · Student access is not enabled</div>
    </div>
  );
}

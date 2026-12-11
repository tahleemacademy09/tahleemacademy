import React, { useMemo, useState } from "react";
import {
  ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, CirclePlay,
  Clock3, Headphones, LockKeyhole, MoonStar, Sparkles, Sunrise,
} from "lucide-react";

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

type View = "overview" | "journey";

const chapters = [
  { name: "The Crescent Begins", range: "Days 1–10", first: 1, last: 10, note: "Intention, beginnings and building good habits" },
  { name: "The Month of Mercy", range: "Days 11–20", first: 11, last: 20, note: "Patience, generosity and seeking forgiveness" },
  { name: "The Nights of Light", range: "Days 21–30", first: 21, last: 30, note: "The final ten nights and the joy of Eid" },
];

export default function AdminRamadanQuestExperience({
  playerName = "Quest preview",
  currentDay = 3,
  unlockedUpToDay = 3,
  streakDays = 3,
  completedDeeds = 1,
  totalDeeds = 3,
  onEnterStoryAndDeeds,
  onStartAudioStory,
}: QuestScreenProps) {
  const [view, setView] = useState<View>("overview");
  const [selectedDay, setSelectedDay] = useState(currentDay);
  const [notice, setNotice] = useState("");

  const progress = Math.max(0, Math.min(100, Math.round((unlockedUpToDay / 30) * 100)));
  const deedProgress = Math.max(0, Math.min(100, Math.round((completedDeeds / Math.max(1, totalDeeds)) * 100)));
  const chapter = useMemo(() => chapters.find((item) => selectedDay >= item.first && selectedDay <= item.last) ?? chapters[0], [selectedDay]);

  const chooseDay = (day: number) => {
    setSelectedDay(day);
    setNotice(day > unlockedUpToDay ? `Day ${day} is locked in this preview. Complete the earlier days to unlock it.` : "");
  };
  const enterDay = () => {
    if (selectedDay > unlockedUpToDay) {
      setNotice("This day is locked. Complete the earlier days first.");
      return;
    }
    setNotice("");
    onEnterStoryAndDeeds?.(selectedDay);
  };

  return (
    <div className="min-h-screen w-full bg-[#f5f3ed] text-[#172b25]">
      <div className="mx-auto max-w-[1180px] px-4 py-5 sm:px-7 sm:py-8 lg:px-10">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#173d32] text-[#e7c982] shadow-sm">
              <MoonStar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8b7950]">Tahleem Academy · Programmes</p>
              <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-[#17352c] sm:text-2xl">Ramadan Quest</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[#e5dfd0] bg-white/80 px-3.5 py-2 text-xs font-medium text-[#6c705f]">
            <span className="h-2 w-2 rounded-full bg-[#c49b4a]" />
            Admin preview
          </div>
        </header>

        <section className="relative overflow-hidden rounded-[26px] bg-[#173d32] px-5 py-7 text-white shadow-[0_16px_40px_rgba(24,55,44,0.12)] sm:px-9 sm:py-10">
          <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-[#e7c982]/15" />
          <div className="pointer-events-none absolute -right-2 -top-10 h-52 w-52 rounded-full border border-[#e7c982]/10" />
          <div className="relative grid gap-8 md:grid-cols-[1fr_auto] md:items-end">
            <div className="max-w-[620px]">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#e7c982]/25 bg-white/5 px-3 py-1.5 text-[11px] font-medium tracking-wide text-[#f1dca7]">
                <Sparkles className="h-3.5 w-3.5" /> A month of stories, worship and good deeds
              </div>
              <p className="text-sm text-[#d5dfd7]">Assalamu alaykum, {playerName}</p>
              <h2 className="mt-2 max-w-[560px] font-serif text-[30px] leading-[1.12] tracking-tight text-[#fff8e9] sm:text-[42px]">
                Make every day of Ramadan meaningful.
              </h2>
              <p className="mt-3 max-w-[490px] text-sm leading-6 text-[#d3dfd7]">
                Follow a gentle 30-day journey through stories, daily deeds and remembrance. Take it one day at a time.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" onClick={enterDay} className="inline-flex items-center gap-2 rounded-xl bg-[#e7c982] px-5 py-3 text-sm font-bold text-[#21382e] shadow-sm transition hover:bg-[#f0d99e]">
                  Open Day {selectedDay} <ArrowRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setView("journey")} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10">
                  Explore the journey
                </button>
              </div>
            </div>
            <div className="grid min-w-[220px] grid-cols-2 gap-3 md:w-[260px]">
              <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4">
                <CalendarDays className="mb-3 h-4 w-4 text-[#e7c982]" />
                <p className="text-2xl font-semibold text-white">{unlockedUpToDay}<span className="text-sm font-normal text-white/55"> / 30</span></p>
                <p className="mt-1 text-[11px] text-[#cbd8cf]">Days reached</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4">
                <Sparkles className="mb-3 h-4 w-4 text-[#e7c982]" />
                <p className="text-2xl font-semibold text-white">{streakDays}</p>
                <p className="mt-1 text-[11px] text-[#cbd8cf]">Day streak</p>
              </div>
            </div>
          </div>
          <div className="relative mt-8">
            <div className="mb-2 flex items-center justify-between text-[11px] text-[#d5dfd7]">
              <span>Journey progress</span><span>{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-[#e7c982] transition-all" style={{ width: progress + "%" }} />
            </div>
          </div>
        </section>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a18a5b]">Your pathway</p>
            <h3 className="mt-1 text-xl font-semibold tracking-tight text-[#203a30]">{view === "overview" ? "A simple path through the month" : "Explore all 30 days"}</h3>
          </div>
          <div className="inline-flex rounded-xl border border-[#e6e0d3] bg-white p-1 shadow-sm">
            <button type="button" onClick={() => setView("overview")} className={"rounded-lg px-3.5 py-2 text-xs font-semibold transition " + (view === "overview" ? "bg-[#173d32] text-white" : "text-[#6d7469] hover:bg-[#f5f3ed]")}>Overview</button>
            <button type="button" onClick={() => setView("journey")} className={"rounded-lg px-3.5 py-2 text-xs font-semibold transition " + (view === "journey" ? "bg-[#173d32] text-white" : "text-[#6d7469] hover:bg-[#f5f3ed]")}>30-day journey</button>
          </div>
        </div>

        {view === "overview" ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
            <section className="rounded-[22px] border border-[#e9e4d8] bg-white p-5 shadow-[0_5px_22px_rgba(32,48,39,0.035)] sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#9a8352]">CURRENT CHAPTER</p>
                  <h4 className="mt-1 text-lg font-semibold text-[#203a30]">{chapter.name}</h4>
                  <p className="mt-1 text-sm text-[#7c8176]">{chapter.range} · {chapter.note}</p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f1e6] text-[#98783c]"><Sunrise className="h-5 w-5" /></div>
              </div>
              <div className="mt-6 flex items-center gap-3 rounded-2xl bg-[#f6f5ef] p-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#173d32] font-serif text-lg font-semibold text-[#f1d99f]">{String(currentDay).padStart(2, "0")}</div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#9a8352]">Up next</p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-[#203a30]">Day {currentDay} · {currentDay === 3 ? "The Stranger in the Oasis" : "Your next chapter"}</p>
                  <p className="mt-0.5 text-xs text-[#85897e]">Story, reflection and daily deeds</p>
                </div>
                <button type="button" onClick={enterDay} aria-label={"Open day " + currentDay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#ddd5c3] bg-white text-[#315b48] transition hover:bg-[#f0eadb]"><ChevronRight className="h-4 w-4" /></button>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {chapters.map((item, index) => {
                  const done = unlockedUpToDay > item.last;
                  const active = currentDay >= item.first && currentDay <= item.last;
                  return <button key={item.first} type="button" onClick={() => { chooseDay(item.first); setView("journey"); }} className={"rounded-xl border p-3 text-left transition " + (active ? "border-[#c9ad70] bg-[#fbf8ef]" : "border-[#eeeae1] bg-white hover:border-[#d8cfbb]")}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#9a8352]">Chapter 0{index + 1}</span>
                      {done ? <Check className="h-4 w-4 text-[#54806a]" /> : <span className="text-[10px] text-[#8b8e83]">{item.range}</span>}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[#294438]">{item.name}</p>
                    <p className="mt-1 text-[11px] leading-4 text-[#888c81]">{item.note}</p>
                  </button>;
                })}
              </div>
            </section>

            <aside className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <section className="rounded-[22px] border border-[#e9e4d8] bg-white p-5 shadow-[0_5px_22px_rgba(32,48,39,0.035)]">
                <div className="flex items-center gap-2 text-[#98783c]"><BookOpen className="h-4 w-4" /><p className="text-xs font-bold uppercase tracking-[0.14em]">Story & deeds</p></div>
                <div className="mt-4 flex items-end justify-between">
                  <p className="text-3xl font-semibold tracking-tight text-[#203a30]">{completedDeeds}<span className="text-base font-normal text-[#a0a397"> / {totalDeeds}</span></p>
                  <p className="text-xs font-semibold text-[#6c806e]">{deedProgress}% complete</p>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#eeeee8]"><div className="h-full rounded-full bg-[#789477]" style={{ width: deedProgress + "%" }} /></div>
                <p className="mt-3 text-xs leading-5 text-[#85897e]">Small, consistent actions make the journey meaningful.</p>
              </section>
              <section className="rounded-[22px] border border-[#e9e4d8] bg-[#eee9dc] p-5">
                <div className="flex items-center gap-2 text-[#806a3e]"><Headphones className="h-4 w-4" /><p className="text-xs font-bold uppercase tracking-[0.14em]">Listen & reflect</p></div>
                <h4 className="mt-3 text-base font-semibold text-[#294438]">A story for today</h4>
                <p className="mt-1 text-xs leading-5 text-[#73776b]">Take a quiet moment to listen to the daily story.</p>
                <button type="button" onClick={() => onStartAudioStory?.(selectedDay)} className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#315b48] hover:text-[#173d32]"> <CirclePlay className="h-4 w-4" /> Play audio story <ArrowRight className="h-3.5 w-3.5" /></button>
              </section>
            </aside>
          </div>
        ) : (
          <section className="mt-4 rounded-[22px] border border-[#e9e4d8] bg-white p-5 shadow-[0_5px_22px_rgba(32,48,39,0.035)] sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div><h4 className="text-base font-semibold text-[#203a30]">Choose a day</h4><p className="mt-1 text-xs text-[#85897e]">Completed and available days are open. Future days remain locked.</p></div>
              <div className="flex items-center gap-3 text-[10px] text-[#777e72]"><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#6c9277]" /> Complete</span><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d2b46f]" /> Available</span><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d9d9d2]" /> Locked</span></div>
            </div>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-10">
              {Array.from({ length: 30 }, (_, index) => index + 1).map((day) => {
                const locked = day > unlockedUpToDay;
                const done = day < currentDay;
                const active = selectedDay === day;
                return <button key={day} type="button" disabled={locked} onClick={() => chooseDay(day)} aria-label={`Day ${day}${locked ? ", locked" : done ? ", completed" : ", available"}`} className={"relative flex aspect-square flex-col items-center justify-center rounded-xl border text-sm font-semibold transition " + (active ? "border-[#b7944e] bg-[#f7efd9] text-[#6d5120] ring-2 ring-[#d8c18b]/40" : done ? "border-[#dce7dc] bg-[#edf4ed] text-[#52745a]" : locked ? "cursor-not-allowed border-[#eeeee9] bg-[#f7f7f4] text-[#c0c1b9]" : "border-[#eadfbe] bg-[#fbf8ef] text-[#8b6e35] hover:border-[#c5a35d]")}>
                  {done ? <Check className="mb-0.5 h-3.5 w-3.5" /> : locked ? <LockKeyhole className="mb-0.5 h-3 w-3" /> : null}
                  {String(day).padStart(2, "0")}
                </button>;
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f6f5ef] p-4">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9a8352]">Selected day</p><p className="mt-1 text-sm font-semibold text-[#203a30]">Day {selectedDay} · {selectedDay > unlockedUpToDay ? "Locked" : selectedDay < currentDay ? "Completed" : "Available"}</p></div>
              <button type="button" disabled={selectedDay > unlockedUpToDay} onClick={enterDay} className="inline-flex items-center gap-2 rounded-xl bg-[#173d32] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#245442] disabled:cursor-not-allowed disabled:opacity-40">Open day <ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
            {notice && <p role="status" className="mt-3 text-xs text-[#946c2d]">{notice}</p>}
          </section>
        )}

        <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e0d5] pt-4 text-[10px] text-[#92958a]">
          <span>Tahleem Academy · Ramadan Quest</span>
          <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" /> Admin preview · Student access is disabled</span>
        </footer>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Play, Pause, RotateCcw, ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react";

const scenes = [
  { label: "What is the present tense?", ar: "الْفِعْلُ الْمُضَارِعُ", en: "The present-tense verb describes an action happening now or something a person does regularly.", example: "أَنَا أَقْرَأُ الْآنَ", meaning: "I am reading now.", visual: "📖", note: "NOW • EVERY DAY" },
  { label: "Look at the beginning", ar: "أَكْتُبُ", en: "Many present-tense verbs begin with one of these letters: أ ، ن ، ي ، ت. These letters help us recognise who is doing the action.", example: "أَكْتُبُ • نَكْتُبُ • يَكْتُبُ • تَكْتُبُ", meaning: "I write • we write • he writes • you/she writes", visual: "🔎", note: "أ  ن  ي  ت" },
  { label: "I and we", ar: "أَنَا أَكْتُبُ  |  نَحْنُ نَكْتُبُ", en: "With أنا, the verb begins with أ. With نحن, it begins with ن. Say each sentence aloud.", example: "أَنَا أَقْرَأُ.  نَحْنُ نَقْرَأُ.", meaning: "I read. We read.", visual: "🙋", note: "أَنَا → أَ  •  نَحْنُ → نَ" },
  { label: "You: masculine and feminine", ar: "أَنْتَ تَكْتُبُ  |  أَنْتِ تَكْتُبِينَ", en: "When speaking to one male, say أنتَ تكتبُ. When speaking to one female, say أنتِ تكتبينَ. Listen for the extra ي ن at the end of the feminine form.", example: "أَنْتَ تَدْرُسُ.  أَنْتِ تَدْرُسِينَ.", meaning: "You (male) study. You (female) study.", visual: "👦  👧", note: "أَنْتَ → تَفْعَلُ  •  أَنْتِ → تَفْعَلِينَ" },
  { label: "He and she", ar: "هُوَ يَكْتُبُ  |  هِيَ تَكْتُبُ", en: "With هو, the verb begins with ي. With هي, it begins with ت. The verb form تكتبُ can mean 'you (male) write' or 'she writes'; the pronoun tells us which meaning is intended.", example: "هُوَ يَقْرَأُ.  هِيَ تَقْرَأُ.", meaning: "He reads. She reads.", visual: "🧑  👩", note: "هُوَ → يَ  •  هِيَ → تَ" },
  { label: "Build simple sentences", ar: "أَذْهَبُ إِلَى الْمَدْرَسَةِ.  أَقْرَأُ كِتَابًا.", en: "Now put the verb into a complete sentence. Add who, what, where or when to make the meaning clear.", example: "هِيَ تَكْتُبُ الدَّرْسَ.  نَحْنُ نَذْهَبُ صَبَاحًا.", meaning: "She writes the lesson. We go in the morning.", visual: "🧩", note: "PRONOUN + VERB + MORE INFORMATION" },
  { label: "Connect it to the past tense", ar: "أَمْسِ ذَهَبْتُ. الْيَوْمَ أَذْهَبُ.", en: "Remember Week 1: ذهبْتُ tells us the action happened in the past. أذهبُ tells us about now or a regular action. Notice how the verb changes with the time.", example: "أَمْسِ قَرَأْتُ قِصَّةً. الْيَوْمَ أَقْرَأُ قِصَّةً.", meaning: "Yesterday I read a story. Today I am reading a story.", visual: "⏳", note: "أَمْسِ = PAST  •  الْيَوْمَ = NOW / TODAY" },
  { label: "A short reading passage", ar: "ذَهَبَ أَحْمَدُ إِلَى الْمَدْرَسَةِ أَمْسِ. الْيَوْمَ يَذْهَبُ مُبَكِّرًا. يَقْرَأُ الدَّرْسَ وَيَكْتُبُ الْوَاجِبَ. أُخْتُهُ فَاطِمَةُ تَقْرَأُ كِتَابًا، وَهُمَا يَدْرُسَانِ مَعًا.", en: "Read the passage slowly. Find the past-tense verb first, then find the present-tense verbs. Notice the familiar school vocabulary and simple sentences.", example: "ذَهَبَ = past  •  يَذْهَبُ، يَقْرَأُ، يَكْتُبُ، تَقْرَأُ = present", meaning: "Ahmad went to school yesterday. Today he goes early. He reads the lesson and writes the homework. His sister Fatimah reads a book, and the two study together.", visual: "🏫", note: "FIND THE PAST • FIND THE PRESENT" },
  { label: "Check your understanding", ar: "مَنْ يَكْتُبُ الْوَاجِبَ؟", en: "Pause and answer aloud: Which word in the passage tells you that Ahmad writes? Which verb describes what happened yesterday? Change هو يقرأُ to أنا and then to نحن.", example: "هُوَ يَقْرَأُ → أَنَا أَقْرَأُ → نَحْنُ نَقْرَأُ", meaning: "He reads → I read → We read", visual: "✍️", note: "YOUR TURN — SAY IT, THEN WRITE IT" },
];

export default function PresentTenseAnimatedExplainer() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(false);
  const scene = scenes[step];
  const progress = useMemo(() => ((step + 1) / scenes.length) * 100, [step]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (step >= scenes.length - 1) setPlaying(false);
      else setStep(s => s + 1);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [playing, step]);

  useEffect(() => () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);

  const speak = () => {
    if (!("speechSynthesis" in window)) return;
    if (voice) { window.speechSynthesis.cancel(); setVoice(false); return; }
    const utterance = new SpeechSynthesisUtterance(scene.en);
    utterance.lang = "en";
    utterance.rate = 0.88;
    utterance.onend = () => setVoice(false);
    setVoice(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const go = (next: number) => {
    setStep(Math.max(0, Math.min(scenes.length - 1, next)));
    setPlaying(false);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setVoice(false);
  };

  return (
    <section aria-label="Animated explanation: Arabic present tense" style={{ width: "100%", background: "#f8faf7", border: "1px solid #d9e6dc", borderRadius: 18, overflow: "hidden", color: "#183b2b" }}>
      <style>{`
        @keyframes explainerFloat { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-9px)} }
        @keyframes explainerIn { from{opacity:0;transform:translateY(12px) scale(.98)} to{opacity:1;transform:translateY(0) scale(1)} }
        @keyframes explainerGlow { 0%,100%{box-shadow:0 0 0 0 rgba(201,168,76,.12)} 50%{box-shadow:0 0 0 12px rgba(201,168,76,0)} }
      `}</style>
      <div style={{ padding: "15px 16px 12px", background: "linear-gradient(120deg,#0f3b2b,#17634a)", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div><div style={{ fontSize: 11, opacity: .78, letterSpacing: 1 }}>TAHLEEM ACADEMY • WATCH & LEARN</div><div style={{ fontWeight: 800, fontSize: 17, marginTop: 3 }}>Animated lesson explanation</div></div>
          <span style={{ border: "1px solid #d8bd70", color: "#f4dda0", borderRadius: 30, padding: "5px 9px", fontSize: 11 }}> {step + 1} / {scenes.length} </span>
        </div>
        <div style={{ height: 4, background: "#ffffff30", borderRadius: 10, marginTop: 13, overflow: "hidden" }}><div style={{ height: "100%", width: progress + "%", background: "#e5c76e", transition: "width .3s" }} /></div>
      </div>
      <div key={step} style={{ padding: "clamp(18px,4vw,28px)", animation: "explainerIn .45s ease both" }}>
        <div style={{ textAlign: "center", padding: "8px 0 18px" }}>
          <div style={{ fontSize: "clamp(48px,13vw,76px)", lineHeight: 1.2, animation: "explainerFloat 3s ease-in-out infinite" }}>{scene.visual}</div>
          <div style={{ marginTop: 12, fontSize: 12, fontWeight: 800, color: "#9a7622", letterSpacing: .6 }}>{scene.label}</div>
          <div dir="rtl" style={{ fontFamily: "'Noto Sans Arabic', system-ui, sans-serif", fontSize: "clamp(23px,6vw,34px)", lineHeight: 1.9, fontWeight: 800, marginTop: 8, color: "#0f513b" }}>{scene.ar}</div>
          <div style={{ display: "inline-block", marginTop: 8, borderRadius: 30, padding: "6px 13px", background: "#f2e8c9", color: "#765816", fontSize: 11, fontWeight: 800 }}>{scene.note}</div>
        </div>
        <div style={{ background: "white", border: "1px solid #e3e9e3", borderRadius: 14, padding: 15, lineHeight: 1.7, fontSize: 14 }}>{scene.en}</div>
        <div style={{ background: "#edf5ef", borderLeft: "4px solid #17634a", borderRadius: 10, padding: 13, marginTop: 11 }}>
          <div dir="rtl" style={{ fontFamily: "'Noto Sans Arabic', system-ui, sans-serif", fontWeight: 800, fontSize: 19, lineHeight: 1.9 }}>{scene.example}</div>
          <div style={{ fontSize: 12, color: "#5a6c60", marginTop: 5 }}>{scene.meaning}</div>
        </div>
      </div>
      <div style={{ padding: "12px 14px 15px", borderTop: "1px solid #e1e9e1", background: "white" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
          <button onClick={() => go(0)} aria-label="Replay from start" style={control}><RotateCcw size={16}/> Replay</button>
          <button onClick={speak} style={control}>{voice ? <VolumeX size={16}/> : <Volume2 size={16}/>} {voice ? "Stop voice" : "Hear explanation"}</button>
          <button onClick={() => setPlaying(p => !p)} style={{ ...control, background: "#0f513b", color: "white", borderColor: "#0f513b" }}>{playing ? <Pause size={16}/> : <Play size={16}/>} {playing ? "Pause" : "Play lesson"}</button>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 10 }}>
          <button disabled={step === 0} onClick={() => go(step - 1)} style={nav}><ChevronLeft size={17}/> Previous</button>
          <button disabled={step === scenes.length - 1} onClick={() => go(step + 1)} style={nav}>Next <ChevronRight size={17}/></button>
        </div>
        <p style={{ textAlign: "center", fontSize: 10, color: "#819087", margin: "10px 0 0" }}>The explanation advances automatically during playback. Use Next to learn at your own pace.</p>
      </div>
    </section>
  );
}

const control: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 12px", borderRadius: 10, border: "1px solid #d8e2d9", background: "#f8faf7", color: "#234b37", fontSize: 12, fontWeight: 700, cursor: "pointer" };
const nav: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 4, padding: "8px 10px", borderRadius: 9, border: "1px solid #d8e2d9", background: "white", color: "#234b37", fontSize: 12, fontWeight: 700, cursor: "pointer" };

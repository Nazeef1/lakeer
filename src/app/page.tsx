"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Notebook from "@/components/Notebook";
import { ConfirmList, VerdictList } from "@/components/StepList";
import Chat from "@/components/Chat";
import Brain from "@/components/Brain";
import Report from "@/components/Report";
import { Diary, HowItWorks } from "@/components/Pages";
import { PlainMath, RichText } from "@/components/Math";
import { LANGS, langOf } from "@/lib/i18n";
import { api, diaryCounts, KEY_STORE, prepareImage, readDiary, userKey, writeDiary } from "@/lib/client";
import { initialState } from "@/lib/policy";
import { PERSONA_LIST } from "@/lib/personas";
import { byId } from "@/lib/misconceptions";
import type { BrainEvent, ChatMsg, Diagnosis, EngineReport, Reading, TutorState, TutorTurnResult } from "@/lib/types";

type View = "home" | "read" | "bench" | "report" | "diary" | "how";

// Two real phone photos of handwritten attempts + two rendered notebook pages.
const SAMPLES = [
  { id: "real-discriminant", file: "real-discriminant.jpg", title: "Nature of roots", sub: "Real photo · Quadratic Equations", real: true },
  { id: "real-binomial", file: "real-binomial.jpg", title: "(x + 2)² = 4x + 13", sub: "Real photo · Quadratic Equations", real: true },
  { id: "ap", file: "ap.png", title: "20th term of an AP", sub: "Arithmetic Progressions · Kabir", real: false },
  { id: "trig", file: "trig.png", title: "sin A = 3/5, find cos A", sub: "Trigonometry · Zoya", real: false },
];
const DEMO_FOR: Record<string, string> = { quick: "real-discriminant", confused: "real-binomial", hunter: "ap" };

interface Health { ok: boolean; model: string | null; serverKey?: boolean }

function Loader({ steps }: { steps: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(steps.length - 1, x + 1)), 3200);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <>
      {steps.map((s, k) => (
        <div key={s} className={`loader-step ${k < i ? "done" : k === i ? "on" : "wait"}`}><span className="b">{k < i ? "✓" : ""}</span>{s}</div>
      ))}
    </>
  );
}

export default function Home() {
  const [view, setView] = useState<View>("home");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [lang, setLang] = useState("en");
  const [voice, setVoice] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");

  const [image, setImage] = useState("");
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [edited, setEdited] = useState<Set<number>>(new Set());
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [engine, setEngine] = useState<EngineReport | null>(null);
  const [sealed, setSealed] = useState("");
  const [model, setModel] = useState("");
  const [tstate, setTstate] = useState<TutorState>(initialState());
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [events, setEvents] = useState<BrainEvent[]>([]);
  const [busy, setBusy] = useState<false | "read" | "diagnose" | "tutor">(false);
  const [error, setError] = useState("");
  const [focus, setFocus] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [autopilot, setAutopilot] = useState<{ persona: string | null; running: boolean }>({ persona: null, running: false });
  const [demo, setDemo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const saved = useRef(false);

  /* ---------- boot ---------- */
  const refreshHealth = useCallback(() => {
    const k = userKey();
    fetch("/api/health", { headers: k ? { "x-gemini-key": k } : {} }).then((r) => r.json()).then(setHealth).catch(() => setHealth({ ok: false, model: null }));
  }, []);
  useEffect(() => {
    const t = localStorage.getItem("lakeer.theme") as "light" | "dark" | null;
    if (t) setTheme(t);
    const l = localStorage.getItem("lakeer.lang");
    if (l) setLang(l);
    setKeyDraft(userKey());
    refreshHealth();
  }, [refreshHealth]);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("lakeer.theme", theme); }, [theme]);
  useEffect(() => { localStorage.setItem("lakeer.lang", lang); }, [lang]);

  /* ---------- flow ---------- */
  const reset = () => {
    setImage(""); setReading(null); setDiagnosis(null); setEngine(null); setSealed(""); setMessages([]); setEvents([]);
    setTstate(initialState()); setError(""); setEdited(new Set()); setAutopilot({ persona: null, running: false }); setDemo(null);
    setSampleId(null); saved.current = false;
  };

  const startRead = useCallback(async (dataUrl: string, sample: string | null) => {
    setImage(dataUrl); setSampleId(sample); setView("read"); setError(""); setReading(null); setBusy("read");
    try {
      const r = await api<{ reading: Reading; model: string }>("/api/read", { image: dataUrl });
      setReading(r.reading); setModel(r.model);
    } catch (e) {
      // offline safety net for the bundled samples
      if (sample) {
        try {
          const c = await fetch(`/cache/${sample}.read.json`).then((x) => (x.ok ? x.json() : Promise.reject()));
          setReading(c.reading); setModel("cached");
          setError(`Live AI unavailable (${(e as Error).message}). Showing a saved reading of this sample.`);
        } catch { setError((e as Error).message); }
      } else setError((e as Error).message);
    } finally { setBusy(false); }
  }, []);

  const pickFile = async (f: File | Blob | null | undefined) => {
    if (!f) return;
    reset();
    try { startRead(await prepareImage(f), null); } catch (e) { setError((e as Error).message); }
  };

  const pickSample = async (id: string, persona: string | null = null) => {
    reset();
    if (persona) setDemo(persona);
    const file = SAMPLES.find((x) => x.id === id)?.file ?? `${id}.png`;
    const dataUrl = await prepareImage(`/samples/${file}`, 1400);
    startRead(dataUrl, id);
  };

  const diagnose = useCallback(async () => {
    if (!reading) return;
    setBusy("diagnose"); setError("");
    const sent: Reading = { ...reading, steps: reading.steps.map((s) => (edited.has(s.id) ? { ...s, math: [] } : s)) };
    const memory = diaryCounts();
    try {
      const r = await api<{ diagnosis: Diagnosis; engine: EngineReport; sealed: string; model: string }>("/api/diagnose", { reading: sent, lang, memory });
      startBench(r.diagnosis, r.engine, r.sealed, r.model);
    } catch (e) {
      if (sampleId && !edited.size) {
        try {
          const c = await fetch(`/cache/${sampleId}.diagnose.json`).then((x) => (x.ok ? x.json() : Promise.reject()));
          setError(`Live AI unavailable (${(e as Error).message}). Using a saved diagnosis; replies will use the offline hint ladder.`);
          startBench(c.diagnosis, c.engine, c.sealed, "cached");
        } catch { setError((e as Error).message); }
      } else setError((e as Error).message);
    } finally { setBusy(false); }
  }, [reading, edited, lang, sampleId]);

  const startBench = (d: Diagnosis, eng: EngineReport, s: string, m: string) => {
    setDiagnosis(d); setEngine(eng); setSealed(s); setModel(m);
    const st = initialState();
    setTstate(st);
    const now = Date.now();
    const past = readDiary().filter((x) => x.id === d.misconceptionId).length;
    const ev: BrainEvent[] = [
      { t: now, kind: "engine", text: `Engine checked ${eng.checkedCount}/${eng.steps.length} lines; first inconsistency: ${eng.firstBreak ? `line ${eng.firstBreak}` : "none it could decide"}` },
      { t: now, kind: "info", text: `AI says line ${d.aiBreakStep} (${d.kind}) → final: line ${d.breakStep} [${d.consensus}]` },
      { t: now, kind: "info", text: `Student's silent rule: ${d.studentRule}` },
      { t: now, kind: "move", text: "Start at rung 1: POINT at the line, explain nothing" },
    ];
    if (past) ev.splice(2, 0, { t: now, kind: "memory", text: `Mistake Diary: "${byId(d.misconceptionId).name}" seen ${past}× before on this device` });
    setEvents(ev);
    const opener = past ? `${d.ladder[0]}\n\n(I've seen this kind of slip in your notebook before, so let's nail it today.)` : d.ladder[0];
    setMessages([{ role: "tutor", text: opener, rung: "point" }]);
    setView("bench");
  };

  const sendTurn = useCallback(async (text: string, img?: string, sim?: string) => {
    if (!reading || !diagnosis || !engine) return;
    const mine: ChatMsg = { role: "student", text, image: img, sim };
    const history = [...messages];
    setMessages((m) => [...m, mine]);
    setBusy("tutor"); setError("");
    try {
      const r = await api<TutorTurnResult>("/api/tutor", {
        reading, diagnosis, engine, sealed, state: tstate, history, message: text, image: img, lang, memory: diaryCounts(),
      });
      setMessages((m) => {
        const copy = [...m];
        const last = copy[copy.length - 1];
        if (last === mine && r.engineNote) copy[copy.length - 1] = { ...mine, engineNote: r.engineNote };
        return [...copy, { role: "tutor", text: r.message, rung: r.state.phase === "repair" ? r.rung : undefined, widget: r.widget, signal: r.signal }];
      });
      setTstate(r.state);
      setEvents((e) => [...e, ...r.events]);
      if (r.source === "fallback") setEvents((e) => [...e, { t: Date.now(), kind: "info", text: "Offline ladder used for this turn" }]);
    } catch (e) {
      setError((e as Error).message);
      setAutopilot((a) => ({ ...a, running: false }));
    } finally { setBusy(false); }
  }, [reading, diagnosis, engine, sealed, tstate, messages, lang]);

  /* ---------- session end → diary ---------- */
  useEffect(() => {
    if (tstate.phase === "done" && diagnosis && reading && !saved.current) {
      saved.current = true;
      writeDiary({ id: diagnosis.misconceptionId, at: Date.now(), question: reading.question, resolved: !tstate.teacherFlag, rungs: tstate.rungsUsed, turns: tstate.turn });
      setAutopilot((a) => ({ ...a, running: false }));
    }
  }, [tstate, diagnosis, reading]);

  /* ---------- one-click demo + autopilot ---------- */
  useEffect(() => {
    if (demo && view === "read" && reading && !busy) {
      const t = setTimeout(() => diagnose(), 1800);
      return () => clearTimeout(t);
    }
  }, [demo, view, reading, busy, diagnose]);
  useEffect(() => {
    if (demo && view === "bench" && !autopilot.running && !autopilot.persona) setAutopilot({ persona: demo, running: true });
  }, [demo, view, autopilot]);

  useEffect(() => {
    if (!autopilot.running || !autopilot.persona || busy || view !== "bench" || tstate.phase === "done" || !reading) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "tutor") return;
    if (messages.length > 30) { setAutopilot((a) => ({ ...a, running: false })); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ message: string; name: string }>("/api/simulate", { persona: autopilot.persona, reading, history: messages, lang });
        if (!cancelled) sendTurn(r.message, undefined, r.name);
      } catch (e) {
        if (!cancelled) { setError((e as Error).message); setAutopilot((a) => ({ ...a, running: false })); }
      }
    }, 2200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [autopilot, busy, view, messages, tstate.phase, reading, lang, sendTurn]);

  /* ---------- paste / shortcuts ---------- */
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"))?.getAsFile();
      if (f && (view === "home" || view === "read")) { e.preventDefault(); pickFile(f); }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); fileRef.current?.click(); }
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("paste", onPaste); window.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  /* ---------- render helpers ---------- */
  const stage = view === "read" ? (reading ? 3 : 2) : view === "bench" ? (tstate.phase === "done" ? 5 : 4) : view === "report" ? 5 : 0;
  const STAGES = ["Drop", "Read", "Confirm", "Fix", "Note"];
  const verdictMap = Object.fromEntries((engine?.steps || []).map((s) => [s.id, s.verdict]));
  const hasSession = !!diagnosis;

  const navItem = (v: View, label: string, ico: string, color: string, extra?: React.ReactNode, disabled = false) => (
    <button className={`nav-i ${view === v ? "on" : ""}`} onClick={() => !disabled && setView(v)} disabled={disabled} style={disabled ? { opacity: 0.45 } : undefined}>
      <span className="ico" style={{ background: color }}>{ico}</span>{label}{extra}
    </button>
  );

  return (
    <div className="app">
      {/* ---------------- sidebar ---------------- */}
      <aside className="side">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); setView("home"); }}>
          <span className="brand-mark" />
          <span><div className="brand-name">Lakeer</div><div className="brand-sub">लकीर · the line that broke</div></span>
        </a>
        <nav className="nav">
          <div className="nav-h">Workspace</div>
          {navItem("home", "New question", "+", "var(--yellow)")}
          {navItem("bench", "Workbench", "✎", "var(--coral)", hasSession ? <span className="count">L{diagnosis?.breakStep}</span> : null, !hasSession)}
          {navItem("report", "Teacher's note", "✓", "var(--mint)", null, !hasSession)}
          <div className="nav-h">Learn</div>
          {navItem("diary", "Mistake diary", "◐", "var(--lavender)")}
          {navItem("how", "How it thinks", "?", "var(--cyan)")}
        </nav>
        <div className="side-foot">
          <div className="nav-h hide-sm" style={{ margin: "0 4px" }}>Tutor language</div>
          <select className="select" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Tutor language">
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.native}{l.native !== l.label ? ` · ${l.label}` : ""}</option>)}
          </select>
          <div className="row">
            <div className="seg">
              <button className={!voice ? "on" : ""} onClick={() => setVoice(false)}>TEXT</button>
              <button className={voice ? "on" : ""} onClick={() => setVoice(true)}>VOICE</button>
            </div>
            <button className="btn sm" onClick={() => setShowKey(true)}>⚙ Key</button>
          </div>
        </div>
      </aside>

      {/* ---------------- main ---------------- */}
      <main className="main">
        <header className="top">
          <div className="crumbs"><span>Lakeer</span><span className="sep" /><span>{({ home: "New question", read: "Reading", bench: "Workbench", report: "Teacher's note", diary: "Mistake diary", how: "How it thinks" } as Record<View, string>)[view]}</span></div>
          <div className="hints">
            <span><span className="kbd">Ctrl</span> <span className="kbd">V</span> paste photo</span>
            <span><span className="kbd">Ctrl</span> <span className="kbd">O</span> open file</span>
          </div>
          <div className="right">
            <button className={`status ${health?.ok ? "" : "off"}`} onClick={() => setShowKey(true)} title="AI status">
              <span className="dot" style={{ background: health?.ok ? "#fff" : "#111" }} />
              {health == null ? "checking…" : health.ok ? `engine + ${health.model}` : "no AI key"}
            </button>
            <button className="iconbtn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} title="Theme">{theme === "light" ? "☾" : "☀"}</button>
          </div>
        </header>

        <div className="page">
          {(view === "read" || view === "bench" || view === "report") && (
            <div className="stepper no-print">
              {STAGES.map((s, i) => (
                <div key={s} className={i + 1 === stage ? "on" : i + 1 < stage ? "done" : ""}><b>{i + 1 < stage ? "✓" : `0${i + 1}`}</b>{s}</div>
              ))}
            </div>
          )}
          {error && <div className="err" style={{ marginBottom: 16 }}>{error}</div>}

          {/* ---------------- HOME ---------------- */}
          {view === "home" && (
            <>
              <div className="hero">
                <div>
                  <span className="eyebrow"><span className="dot" /> Class 10 maths · reads handwriting <span className="tag yellow">9 Indian languages</span></span>
                  <h1 className="display" style={{ marginTop: 14 }}>Where did your<br />thinking <span className="chipword">break?</span></h1>
                  <p className="lede">Snap your notebook. Lakeer finds <b>the one line</b> where your working went wrong, circles it on your own page, and coaches you to fix it yourself. <b>It never hands you the answer.</b></p>
                  <div
                    className={`drop stripes ${over ? "over" : ""}`}
                    onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                    onDragLeave={() => setOver(false)}
                    onDrop={(e) => { e.preventDefault(); setOver(false); pickFile(e.dataTransfer.files[0]); }}
                    onClick={() => fileRef.current?.click()}
                  >
                    <span className="badge">PHOTO OF YOUR WORKING</span>
                    <div className="plus">+</div>
                    <h3 className="display">Drop your page</h3>
                    <p>The question and your attempt, in one photo.</p>
                    <div className="row" onClick={(e) => e.stopPropagation()}>
                      <button className="btn ink" onClick={() => fileRef.current?.click()}>Choose photo</button>
                      <button className="btn" onClick={() => camRef.current?.click()}>📷 Camera</button>
                      <span className="privacy"><span className="dot" /> answer stays sealed</span>
                    </div>
                  </div>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                  <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                </div>
                <div className="col">
                  <div>
                    <div className="grid-h"><span className="eyebrow">Watch a demo student</span><span className="mono muted" style={{ fontSize: 11 }}>one click · fully live</span></div>
                    <div className="persona-grid">
                      {PERSONA_LIST.map((p) => (
                        <button key={p.id} className="persona" onClick={() => pickSample(DEMO_FOR[p.id], p.id)}>
                          <div className="face" style={{ background: p.color }}>{p.name[0]}</div>
                          <b>{p.name}</b>
                          <span>{p.blurb}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="grid-h"><span className="eyebrow">Or try a sample notebook</span><span className="mono muted" style={{ fontSize: 11 }}>you reply</span></div>
                    <div className="samples">
                      {SAMPLES.map((s) => (
                        <button key={s.id} className="sample" onClick={() => pickSample(s.id)}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/samples/${s.file}`} alt="" />
                          <div><b>{s.title}</b><span>{s.sub}</span>{s.real && <span className="tag mint" style={{ marginTop: 4, display: "inline-flex" }}>handwritten</span>}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="features">
                {[
                  { c: "var(--coral)", i: "◯", t: "Red pen on your page", p: "The broken line is circled on your own photo, not in a generic solution." },
                  { c: "var(--mint)", i: "≡", t: "Checked twice", p: "AI finds the line; a symbolic maths engine re-checks every step." },
                  { c: "var(--yellow)", i: "⚖", t: "Your rule, on trial", p: "Test the rule you used with numbers and watch it fail by itself." },
                  { c: "var(--lavender)", i: "▤", t: "Teacher's note", p: "CBSE step marks before → after, carry-forward credit, next practice." },
                ].map((f) => (
                  <div key={f.t} className="card feature">
                    <span className="sq" style={{ background: f.c }}>{f.i}</span>
                    <h4>{f.t}</h4><p>{f.p}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ---------------- READ / CONFIRM ---------------- */}
          {view === "read" && image && (
            <div className="bench read">
              <div className="card" style={{ overflow: "hidden" }}>
                <div className="card-h"><span className="eyebrow"><span className="dot yellow" /> Your page</span>{reading && <span className="tag">{reading.chapter || reading.topic}</span>}</div>
                <Notebook src={image} steps={reading?.steps || []} scanning={busy === "read"} focus={focus} />
              </div>
              <div className="col">
                {busy === "read" && (
                  <div className="card card-b loader-card">
                    <h2 className="display" style={{ fontSize: 34 }}>Reading your <span className="chipword">handwriting</span></h2>
                    <Loader steps={["Finding each line of working", "Copying it exactly, mistakes included", "Drawing a box around every line", "Turning each line into checkable maths"]} />
                  </div>
                )}
                {reading && (
                  <>
                    <div className="card">
                      <div className="card-h"><span className="eyebrow">The question</span></div>
                      <div className="card-b" style={{ fontSize: 17, fontWeight: 600 }}><PlainMath text={reading.question} /></div>
                    </div>
                    <div className="card">
                      <div className="card-h">
                        <span className="eyebrow"><span className="dot" /> Did I read it right?</span>
                        <span className="muted" style={{ fontSize: 12 }}>edit any line · yellow = unsure</span>
                      </div>
                      <ConfirmList
                        steps={reading.steps}
                        onFocus={setFocus}
                        onChange={(id, text) => {
                          setReading({ ...reading, steps: reading.steps.map((s) => (s.id === id ? { ...s, text, latex: text } : s)) });
                          setEdited((e) => new Set(e).add(id));
                        }}
                      />
                    </div>
                    <div className="row wrap">
                      <button className="btn primary" onClick={diagnose} disabled={!!busy}>{busy === "diagnose" ? "Finding the break…" : "Looks right → find my mistake"}</button>
                      <button className="btn" onClick={() => { reset(); setView("home"); }}>Retake photo</button>
                      {demo && busy !== "diagnose" && <span className="tag lav">demo: auto-confirming…</span>}
                    </div>
                    {busy === "diagnose" && (
                      <div className="card card-b loader-card">
                        <Loader steps={["Reading confirmed", "Solving it independently", "Symbolic engine re-checking every line", "Walking your lines to the first break", "Naming the rule you silently used", "Building your hint ladder"]} />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* ---------------- WORKBENCH ---------------- */}
          {view === "bench" && reading && diagnosis && engine && (
            <div className="bench">
              <div className="col">
                <div className="card" style={{ overflow: "hidden" }}>
                  <div className="card-h"><span className="eyebrow"><span className="dot red" /> Your page</span><span className="tag red">line {diagnosis.breakStep}</span></div>
                  <Notebook src={image} steps={reading.steps} verdicts={verdictMap} breakStep={diagnosis.breakStep} focus={focus} />
                </div>
                <div className="card">
                  <div className="card-h"><span className="eyebrow">Line by line</span>
                    <span className="legend"><span><span className="verdict ok">✓</span>holds</span><span><span className="verdict carried">↳</span>follows the slip</span></span>
                  </div>
                  <VerdictList steps={reading.steps} verdicts={engine.steps} breakStep={diagnosis.breakStep} revealBreak={tstate.phase !== "repair"} onFocus={setFocus} />
                </div>
                {tstate.phase !== "repair" && (
                  <div className="callout mint"><span className="big">✓</span><div><b>What you did right:</b> <RichText text={diagnosis.whatWentRight} /></div></div>
                )}
              </div>
              <Chat
                messages={messages}
                busy={busy === "tutor"}
                onSend={(t, img) => sendTurn(t, img)}
                ttsLang={langOf(lang).tts}
                voiceOn={voice}
                done={tstate.phase === "done"}
                autopilot={autopilot}
                onAutopilot={(persona, running) => setAutopilot({ persona, running })}
                onReport={() => setView("report")}
              />
              <Brain state={tstate} events={events} diagnosis={diagnosis} engine={engine} model={model} />
            </div>
          )}

          {view === "report" && reading && diagnosis && engine && (
            <Report reading={reading} diagnosis={diagnosis} engine={engine} state={tstate} messages={messages} image={image}
              pastCount={readDiary().filter((x) => x.id === diagnosis.misconceptionId).length}
              onNew={() => { reset(); setView("home"); }} />
          )}
          {view === "diary" && <Diary />}
          {view === "how" && <HowItWorks />}
        </div>
      </main>

      {/* ---------------- key modal ---------------- */}
      {showKey && (
        <div className="modal-bg" onClick={() => setShowKey(false)}>
          <div className="card modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-h"><b>AI settings</b><button className="btn ghost sm" onClick={() => setShowKey(false)}>✕</button></div>
            <div className="card-b" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>Status: <b>{health?.ok ? `connected · ${health.model}` : "no key available"}</b>{health?.serverKey ? " (server key)" : ""}</div>
              <div className="muted" style={{ fontSize: 13 }}>
                The hosted demo uses a free-tier key that can run out during busy hours. You can paste your own free Gemini key
                (from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a>). It is stored only in this browser and sent only to this app&apos;s server.
              </div>
              <input className="field" style={{ width: "100%" }} type="password" placeholder="AIza…" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} />
              <div className="row">
                <button className="btn primary" onClick={() => { if (keyDraft.trim()) localStorage.setItem(KEY_STORE, keyDraft.trim()); else localStorage.removeItem(KEY_STORE); setShowKey(false); refreshHealth(); }}>Save</button>
                <button className="btn" onClick={() => { localStorage.removeItem(KEY_STORE); setKeyDraft(""); refreshHealth(); }}>Use server key</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { RichText } from "./Math";
import { WidgetView } from "./Widgets";
import { speak } from "@/lib/client";
import { RUNG_INFO } from "@/lib/policy";
import { PERSONA_LIST } from "@/lib/personas";
import type { ChatMsg } from "@/lib/types";

/* ---------------- scratchpad ---------------- */

function Scratchpad({ onDone, onClose }: { onDone: (dataUrl: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    c.width = r.width * 2; c.height = r.height * 2;
    const ctx = c.getContext("2d")!;
    ctx.scale(2, 2); ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#1d3a8f";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  return (
    <div className="pad">
      <canvas
        ref={ref}
        onPointerDown={(e) => { drawing.current = true; dirty.current = true; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); }}
        onPointerUp={() => (drawing.current = false)}
      />
      <div className="tools">
        <button className="btn sm" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); dirty.current = false; }}>Clear</button>
        <button className="btn sm" onClick={onClose}>✕</button>
        <button className="btn sm primary" onClick={() => {
          if (!dirty.current) return;
          const c = ref.current!;
          const out = document.createElement("canvas"); out.width = c.width; out.height = c.height;
          const o = out.getContext("2d")!; o.fillStyle = "#fffdf6"; o.fillRect(0, 0, out.width, out.height); o.drawImage(c, 0, 0);
          onDone(out.toDataURL("image/jpeg", 0.85));
        }}>Send drawing</button>
      </div>
    </div>
  );
}

/* ---------------- chat ---------------- */

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  onSend: (text: string, image?: string) => void;
  ttsLang: string;
  voiceOn: boolean;
  done: boolean;
  autopilot: { persona: string | null; running: boolean };
  onAutopilot: (persona: string | null, running: boolean) => void;
  onReport: () => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SR = any;

export default function Chat({ messages, busy, onSend, ttsLang, voiceOn, done, autopilot, onAutopilot, onReport }: Props) {
  const [text, setText] = useState("");
  const [pad, setPad] = useState(false);
  const [listening, setListening] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const recRef = useRef<SR>(null);
  const lastSpoken = useRef(0);
  const [canListen, setCanListen] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    setCanListen(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
    const last = messages[messages.length - 1];
    if (voiceOn && last?.role === "tutor" && messages.length > lastSpoken.current) {
      lastSpoken.current = messages.length;
      speak(last.text, ttsLang);
    }
  }, [messages, busy, voiceOn, ttsLang]);

  const send = (t: string, img?: string) => {
    if (busy || (!t.trim() && !img)) return;
    onSend(t.trim(), img);
    setText("");
  };

  const listen = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    if (listening) { recRef.current?.stop(); return; }
    const r = new C();
    r.lang = ttsLang; r.interimResults = true; r.continuous = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    r.onresult = (e: any) => setText(Array.from(e.results).map((x: any) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    recRef.current = r; setListening(true); r.start();
  };

  const lastTutor = [...messages].reverse().find((m) => m.role === "tutor");

  return (
    <div className="card chat">
      <div className="card-h">
        <span className="eyebrow"><span className="dot" /> Tutor · Lakeer</span>
        <span className="row">
          {done && <button className="btn sm primary" onClick={onReport}>Teacher&apos;s note →</button>}
        </span>
      </div>
      <div className="autopilot no-print">
        <b>Autopilot</b>
        <span style={{ fontSize: 12 }}>simulated student:</span>
        {PERSONA_LIST.map((p) => (
          <button key={p.id} title={p.blurb} className={`btn sm ${autopilot.persona === p.id ? "ink" : ""}`} onClick={() => onAutopilot(p.id, true)} disabled={done}>
            {p.name}
          </button>
        ))}
        {autopilot.persona && autopilot.running && <span className="mono" style={{ fontSize: 11 }}>● running</span>}
        {autopilot.running && <button className="btn sm red" onClick={() => onAutopilot(autopilot.persona, false)}>Pause</button>}
      </div>
      <div className="chat-scroll" ref={scroller}>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="who">
              {m.role === "tutor" ? "Lakeer" : m.sim ? `${m.sim} (simulated)` : "You"}
              {m.rung && <span className="tag yellow">{RUNG_INFO[m.rung].short}</span>}
              {m.engineNote && m.role === "student" && <span className="tag mint" title={m.engineNote}>engine checked</span>}
              {m.role === "tutor" && <button className="btn ghost sm" style={{ padding: "0 4px" }} title="Read aloud" onClick={() => speak(m.text, ttsLang)}>🔊</button>}
            </div>
            {m.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.image} alt="handwritten reply" />
            )}
            {m.text && <div className="bubble"><RichText text={m.text} /></div>}
            {m.widget && <WidgetView w={m.widget} onSend={(t) => send(t)} active={m === lastTutor && !done} />}
          </div>
        ))}
        {busy && <div className="msg tutor"><div className="bubble typing"><i /><i /><i /></div></div>}
      </div>
      <div className="composer no-print">
        {pad && <Scratchpad onClose={() => setPad(false)} onDone={(img) => { setPad(false); send(text || "", img); }} />}
        <div className="quick">
          {["I don't get it", "Is it this?", "Just tell me the answer", "Why is that wrong?"].map((q) => (
            <button key={q} onClick={() => send(q)} disabled={busy || done}>{q}</button>
          ))}
        </div>
        <div className="row">
          <textarea
            value={text}
            placeholder={done ? "Session complete" : "Type your fix, e.g. D = 4 + 32 … (Enter to send)"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
            disabled={done}
          />
          <button className="iconbtn" title="Write by hand" onClick={() => setPad(!pad)} disabled={done}>✎</button>
          {canListen && <button className={`iconbtn ${listening ? "on" : ""}`} title="Speak" onClick={listen} style={listening ? { background: "var(--coral)" } : undefined}>🎙</button>}
          <button className="btn primary" onClick={() => send(text)} disabled={busy || !text.trim() || done}>Send</button>
        </div>
      </div>
    </div>
  );
}

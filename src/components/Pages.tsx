"use client";
import { useEffect, useState } from "react";
import { readDiary, type DiaryEntry } from "@/lib/client";
import { byId } from "@/lib/misconceptions";
import { RUNG_INFO, RUNGS } from "@/lib/policy";

export function Diary() {
  const [items, setItems] = useState<DiaryEntry[]>([]);
  useEffect(() => setItems(readDiary()), []);
  const counts = new Map<string, number>();
  items.forEach((e) => counts.set(e.id, (counts.get(e.id) || 0) + 1));
  return (
    <div style={{ maxWidth: 980 }}>
      <h1 className="display" style={{ fontSize: 54 }}>Mistake <span className="chipword">diary</span></h1>
      <p className="lede">Lakeer remembers <b>which kind</b> of mistake you make, not just that you were wrong. If a pattern repeats, the tutor tells you, and the next diagnosis knows about it. Stored only on this device.</p>
      {!items.length && <div className="callout"><span className="big">📓</span>No entries yet. Solve one question and it will appear here.</div>}
      {!!counts.size && (
        <div className="features" style={{ marginTop: 0, marginBottom: 20 }}>
          {[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => (
            <div key={id} className="card feature">
              <div className="row"><span className="sq" style={{ background: n > 1 ? "var(--coral)" : "var(--mint)" }}>{n}</span><span className="tag">{byId(id).chapter}</span></div>
              <h4>{byId(id).name}</h4>
              <p>{n > 1 ? "Repeating pattern" : "Seen once"}</p>
            </div>
          ))}
        </div>
      )}
      <div className="card">
        {items.map((e, i) => (
          <div key={i} className="ln" style={{ gridTemplateColumns: "120px 1fr auto" }}>
            <span className="mono muted" style={{ fontSize: 11 }}>{new Date(e.at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</span>
            <div><b>{byId(e.id).name}</b><div className="muted" style={{ fontSize: 12 }}>{e.question}</div></div>
            <span className={`verdict ${e.resolved ? "ok" : "break"}`}>{e.resolved ? `fixed · ${e.rungs.length} hint${e.rungs.length > 1 ? "s" : ""}` : "flagged"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HowItWorks() {
  const blocks = [
    { c: "var(--yellow)", t: "1 · Read, don't correct", p: "Gemini (vision) transcribes the photo line by line, wrong signs included, with a bounding box for every line so the app can draw on the student's own page. The student confirms or edits the reading first: a tutor that misreads handwriting would be blaming the student for its own mistake." },
    { c: "var(--mint)", t: "2 · Two judges for one mistake", p: "The model proposes the first broken line. Independently, a symbolic engine (math.js) re-checks every line: numeric statements in a 'truth' scope and a 'belief' scope (to separate a fresh error from lines that correctly follow it), one-variable equations by their real root sets, rewrites as identities. If they disagree, the engine wins where it can decide." },
    { c: "var(--coral)", t: "3 · Name the student's rule", p: "Mistakes are rarely random. The diagnosis extracts the rule the student silently believed, for example (a+b)² = a²+b², and builds a Rule on Trial: a tiny balance where the student plugs in numbers and watches their own rule fail. Proof by the student, not by authority." },
    { c: "var(--lavender)", t: "4 · A ladder, decided by code", p: "Point → Ask → Trial → Twin → Blank → Root. Which rung comes next is a pure function of the student's signal (fixed, partial, wrong, confused, asks for answer...) and a struggle score. The model only labels the reply and phrases the move, so behaviour is predictable and testable." },
    { c: "var(--blue)", t: "5 · The answer stays sealed", p: "The correct solution is encrypted (AES-256-GCM) on the server, so the browser never holds it in plain text. Every tutor message passes an answer firewall: if a draft leaks the answer or the corrected line, it is regenerated, and masked as a last resort." },
    { c: "var(--pink)", t: "6 · Proof of learning", p: "Fixing one line isn't learning. After the fix the student finishes alone, then gets an exit-ticket twin: the same trap with new numbers, checked by the engine. The teacher's note shows CBSE-style step marks before → after and carry-forward credit." },
    { c: "var(--cyan)", t: "7 · Two students, simulated", p: "Autopilot plays simulated students (Aarav gets it fast, Meera stays confused, Kabir only wants the answer). They never see the answer key. The same personas power scripts/eval.ts, which measures turns-to-fix and answer-leak rate." },
    { c: "var(--orange)", t: "8 · Built for India", p: "Tutoring in English, Hinglish, Hindi, Marathi, Bengali, Tamil, Telugu, Kannada and Gujarati, read aloud with the browser's voices. Students can reply by typing, speaking, or writing with a finger on the scratchpad." },
  ];
  return (
    <div style={{ maxWidth: 1100 }}>
      <h1 className="display" style={{ fontSize: 54 }}>How it <span className="chipword">thinks</span></h1>
      <p className="lede">Most AI tools ignore the attempt and print a perfect solution. Lakeer is built around the attempt: <b>find the line, name the belief, let the student break it themselves.</b></p>
      <div className="howto">
        {blocks.map((b) => (
          <div className="card" key={b.t}>
            <div className="card-h" style={{ background: b.c, color: "#111", borderTopLeftRadius: 8, borderTopRightRadius: 8 }}><b style={{ textTransform: "uppercase", letterSpacing: "-0.01em" }}>{b.t}</b></div>
            <div className="card-b"><p>{b.p}</p></div>
          </div>
        ))}
      </div>
      <div className="card mt">
        <div className="card-h"><b>The hint ladder</b></div>
        <div className="card-b">
          {RUNGS.map((r, i) => (
            <div key={r} className="ln" style={{ gridTemplateColumns: "34px 150px 1fr" }}>
              <span className="no">{i + 1}</span><b>{RUNG_INFO[r].label}</b><span className="muted">{RUNG_INFO[r].move}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

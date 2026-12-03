"use client";
/** Teacher's note: what a teacher or parent needs in 20 seconds. Printable. */
import { RUNG_INFO } from "@/lib/policy";
import { byId } from "@/lib/misconceptions";
import { PlainMath, RichText } from "./Math";
import type { ChatMsg, Diagnosis, EngineReport, Reading, TutorState } from "@/lib/types";

export default function Report({ reading, diagnosis, engine, state, messages, image, pastCount, onNew }: {
  reading: Reading; diagnosis: Diagnosis; engine: EngineReport; state: TutorState; messages: ChatMsg[];
  image: string; pastCount: number; onNew: () => void;
}) {
  const m = byId(diagnosis.misconceptionId);
  const resolved = state.phase === "done" && !state.teacherFlag;
  const fixedEarly = state.rungsUsed.length <= 2;
  const carried = engine.steps.filter((s) => s.verdict === "carried").length;
  const after = resolved ? diagnosis.marks.total : Math.max(diagnosis.marks.before, Math.min(diagnosis.marks.total, diagnosis.marks.before + 1));
  const secs = Math.round(((state.endedAt ?? Date.now()) - state.startedAt) / 1000);
  const took = secs < 90 ? `${secs}s` : `~${Math.round(secs / 60)} min`;
  const studentTurns = messages.filter((x) => x.role === "student").length;
  return (
    <div className="report">
      <div className="row no-print" style={{ marginBottom: 14 }}>
        <button className="btn" onClick={() => window.print()}>Print / save PDF</button>
        <button className="btn primary" onClick={onNew}>New question</button>
      </div>
      <div className="sheet">
        <div className="sheet-h">
          <div>
            <div className="eyebrow" style={{ color: "#111" }}>Teacher&apos;s note · {new Date().toLocaleDateString("en-IN")}</div>
            <h1 className="display" style={{ fontSize: 40, marginTop: 6 }}>{resolved ? "Fixed it themselves." : "Needs one more pass."}</h1>
          </div>
          <span className={`tag ${resolved ? "mint" : "red"}`} style={{ fontSize: 12 }}>{resolved ? "Resolved" : "Flag for teacher"}</span>
        </div>
        <div className="grid2">
          <div className="cell">
            <h6>Question</h6>
            <div style={{ fontSize: 16, fontWeight: 600 }}><PlainMath text={reading.question} /></div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{reading.chapter}</div>
          </div>
          <div className="cell">
            <h6>Where the thinking broke</h6>
            <div style={{ fontWeight: 800 }}>Line {diagnosis.breakStep}: <span className="hand" style={{ fontWeight: 400, fontSize: 18 }}>{reading.steps.find((s) => s.id === diagnosis.breakStep)?.text}</span></div>
            <div style={{ marginTop: 4 }}>{m.name} <span className="tag" style={{ marginLeft: 6 }}>{diagnosis.kind}</span></div>
          </div>
          <div className="cell">
            <h6>CBSE step marks (estimate)</h6>
            <div className="marks">
              <span className="m" style={{ color: "var(--redpen)" }}>{diagnosis.marks.before}</span><span className="muted">/ {diagnosis.marks.total} as submitted</span>
              <span className="arrow" style={{ fontSize: 26 }}>→</span>
              <span className="m" style={{ color: "var(--ok)" }}>{after}</span><span className="muted">/ {diagnosis.marks.total} now</span>
            </div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>{diagnosis.marks.rationale}</div>
          </div>
          <div className="cell">
            <h6>Carry-forward credit</h6>
            <div>{carried > 0 ? `${carried} later line${carried > 1 ? "s were" : " was"} correct working on top of the one mistake. The method was right.` : "No lines depended on the mistake."}</div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}><RichText text={diagnosis.whatWentRight} /></div>
          </div>
          <div className="cell">
            <h6>Path through the hint ladder</h6>
            <div className="path">
              {state.rungsUsed.map((r, i) => (
                <span key={r} className="row" style={{ gap: 6 }}>
                  {i > 0 && <span className="arrow">→</span>}
                  <span className="tag yellow">{RUNG_INFO[r].short}</span>
                </span>
              ))}
            </div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              {studentTurns} replies · {took} · asked for the answer {state.asks}× · answer never revealed
              {fixedEarly ? " · fixed with a light nudge" : ""}
            </div>
          </div>
          <div className="cell">
            <h6>Pattern across sessions</h6>
            <div>{pastCount > 1 ? `Seen ${pastCount} times on this device. This is a habit, not a one-off.` : "First time this pattern was recorded on this device."}</div>
          </div>
          <div className="cell" style={{ gridColumn: "1 / -1" }}>
            <h6>Suggested next step for the teacher</h6>
            <div>{m.note}</div>
            {diagnosis.twin && <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>Practice item (same trap): <RichText text={diagnosis.twin.question} /></div>}
            {state.teacherFlag && <div style={{ marginTop: 6 }}><b>Prerequisite to revisit:</b> <RichText text={diagnosis.prerequisite} /></div>}
          </div>
        </div>
        <div className="row" style={{ padding: 16, gap: 16, alignItems: "flex-start" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" style={{ width: 160, border: "2px solid var(--line)", borderRadius: 6 }} />
          <div className="muted" style={{ fontSize: 12 }}>
            Generated by Lakeer. The break line was {diagnosis.consensus === "agree" ? "confirmed independently by the symbolic engine" : diagnosis.consensus === "engine-overrode" ? "located by the symbolic engine (it overruled the AI)" : "located by the AI (the engine could not check this line type)"}.
          </div>
        </div>
      </div>
    </div>
  );
}

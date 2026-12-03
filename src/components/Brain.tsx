"use client";
/** The tutor's reasoning, out in the open: struggle, hint ladder, engine checks, every decision. */
import { RUNGS, RUNG_INFO } from "@/lib/policy";
import { byId } from "@/lib/misconceptions";
import type { BrainEvent, Diagnosis, EngineReport, TutorState } from "@/lib/types";

const KIND: Record<string, string> = { slip: "Careless slip", misconception: "Misconception", gap: "Knowledge gap", misread: "Possible misread" };

export default function Brain({ state, events, diagnosis, engine, model }: {
  state: TutorState; events: BrainEvent[]; diagnosis: Diagnosis; engine: EngineReport; model: string;
}) {
  const m = byId(diagnosis.misconceptionId);
  const consensus =
    diagnosis.consensus === "agree" ? { t: "AI + engine agree", c: "mint" } :
    diagnosis.consensus === "engine-overrode" ? { t: "Engine overruled AI", c: "orange" } :
    { t: "AI judgement (engine: n/a)", c: "lav" };
  const secs = Math.round(((state.endedAt ?? Date.now()) - state.startedAt) / 1000);
  return (
    <div className="col brain">
      <div className="card">
        <div className="card-h"><span className="eyebrow"><span className="dot yellow" /> Tutor&apos;s brain</span><span className="tag">{model || "model"}</span></div>
        <div className="card-b diag">
          <div className="row wrap">
            <span className="tag red">Line {diagnosis.breakStep}</span>
            <span className="tag">{KIND[diagnosis.kind] ?? diagnosis.kind}</span>
            <span className={`tag ${consensus.c}`}>{consensus.t}</span>
          </div>
          <div style={{ fontWeight: 800, lineHeight: 1.3 }}>{m.name}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            Engine checked {engine.checkedCount}/{engine.steps.length} lines{engine.answerKeyOk === true ? " · answer key verified ✓" : engine.answerKeyOk === false ? " · answer key unverified" : ""}
          </div>
          <div>
            <div className="row" style={{ justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
              <span>Struggle</span><span className="mono">{state.struggle.toFixed(1)}/10</span>
            </div>
            <div className="meter"><i style={{ width: `${state.struggle * 10}%` }} /></div>
          </div>
          <div className="ladder">
            {RUNGS.map((r, i) => (
              <div key={r} className={`rung ${i === state.rung && state.phase === "repair" ? "now" : ""} ${state.rungsUsed.includes(r) ? "used" : ""}`}>
                <span className="n">{i + 1}</span>
                <span>{RUNG_INFO[r].label}</span>
                <span className="mono" style={{ fontSize: 10 }}>{RUNG_INFO[r].short}</span>
              </div>
            ))}
          </div>
          <div className="stat-row">
            <div className="stat"><small>Phase</small><b style={{ fontSize: 14, textTransform: "uppercase" }}>{state.phase}</b></div>
            <div className="stat"><small>Turns</small><b>{state.turn}</b></div>
            <div className="stat"><small>Firewall</small><b>{state.firewallBlocks + state.asks}</b></div>
          </div>
          {state.teacherFlag && <div className="callout yellow" style={{ fontSize: 12.5 }}><span className="big">⚑</span>Flagged for a human teacher: needs a prerequisite revisit.</div>}
          <div className="muted mono" style={{ fontSize: 10 }}>{secs}s in session</div>
        </div>
      </div>
      <div className="card">
        <div className="card-h"><span className="eyebrow">Decision log</span><span className="mono muted" style={{ fontSize: 11 }}>{events.length}</span></div>
        <div className="card-b events">
          {[...events].reverse().map((e, i) => (
            <div className="ev" key={i}><span className={`k ${e.kind}`}>{e.kind}</span><span>{e.text}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

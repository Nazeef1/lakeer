"use client";
/**
 * Interactive teaching tools that appear inside tutor messages.
 *  - RuleTrial: the student's own (wrong) rule on a balance; they pick numbers
 *    and watch both sides disagree. Computed locally by math.js, no AI involved.
 *  - Blank: their broken line with one gap to fill.
 *  - Choices: 2-3 options for a student who is lost.
 */
import { useMemo, useState } from "react";
import { evalWith } from "@/lib/verify";
import { RichText, TeX } from "./Math";
import type { Widget } from "@/lib/types";

const fmt = (n: number) => (Number.isFinite(n) ? (Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : n.toFixed(3)) : "—");

function RuleTrial({ w, onSend }: { w: NonNullable<Widget["trial"]>; onSend: (t: string) => void }) {
  const [vals, setVals] = useState<Record<string, number>>(() => ({ ...w.suggested }));
  const [tries, setTries] = useState(0);
  const l = useMemo(() => evalWith(w.lhs, vals), [w.lhs, vals]);
  const r = useMemo(() => evalWith(w.rhs, vals), [w.rhs, vals]);
  const equal = Number.isFinite(l) && Number.isFinite(r) && Math.abs(l - r) < 1e-9;
  return (
    <div className="widget">
      <h5><span className="tag red">Rule on trial</span> your rule: <span style={{ textTransform: "none", fontFamily: "var(--font-hand)", fontSize: 15 }}><RichText text={w.rule.includes("$") ? w.rule : `$${w.rule}$`} /></span></h5>
      <div className="trial-vars">
        {w.vars.filter((v) => new RegExp(`\b${v}\b`).test(w.lhs + " " + w.rhs)).map((v) => (
          <label key={v}>
            {v} =
            <input className="field" type="number" value={vals[v] ?? 0} onChange={(e) => { setVals({ ...vals, [v]: parseFloat(e.target.value) || 0 }); setTries((t) => t + 1); }} />
          </label>
        ))}
      </div>
      <div className="scales">
        <div className="pan"><small>left side</small><TeX src={w.lhs.replace(/\*/g, "\\cdot ")} /><div className="v">{fmt(l)}</div></div>
        <div className={`neq ${equal ? "good" : "bad"}`}>{equal ? "=" : "≠"}</div>
        <div className="pan"><small>right side</small><TeX src={w.rhs.replace(/\*/g, "\\cdot ")} /><div className="v">{fmt(r)}</div></div>
      </div>
      <div className="row mt wrap">
        <span className="muted" style={{ fontSize: 12 }}>{equal ? "These match. Try other numbers." : "The two sides disagree, so the rule can't be true."}</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => onSend(`I tried ${Object.entries(vals).map(([k, v]) => `${k}=${v}`).join(", ")}: left side = ${fmt(l)}, right side = ${fmt(r)}. ${equal ? "They match here." : "They are not equal!"}`)}>
          Tell tutor what I found {tries > 0 ? `(${tries} tries)` : ""}
        </button>
      </div>
    </div>
  );
}

function Blank({ template, onSend }: { template: string; onSend: (t: string) => void }) {
  const [v, setV] = useState("");
  const pretty = template.includes("$") ? template : `$${template.replace(/_{3,}/g, "\\boxed{\\;?\\;}")}$`;
  return (
    <div className="widget">
      <h5><span className="tag yellow">Fill one blank</span></h5>
      <div className="blank-tpl"><RichText text={pretty.replace(/_{3,}/g, "▢")} /></div>
      <div className="row">
        <input className="field" style={{ width: 160 }} value={v} onChange={(e) => setV(e.target.value)} placeholder="the missing piece" onKeyDown={(e) => e.key === "Enter" && v && onSend(`${template.replace(/\$/g, "").replace(/_{3,}/, v)}`)} />
        <button className="btn sm primary" disabled={!v} onClick={() => onSend(`${template.replace(/\$/g, "").replace(/_{3,}/, v)}`)}>Check</button>
      </div>
    </div>
  );
}

export function WidgetView({ w, onSend, active }: { w: Widget; onSend: (t: string) => void; active: boolean }) {
  if (!active) return null;
  if (w.type === "trial" && w.trial) return <RuleTrial w={w.trial} onSend={onSend} />;
  if (w.type === "blank" && w.template) return <Blank template={w.template} onSend={onSend} />;
  if (w.type === "choices" && w.choices?.length)
    return (
      <div className="widget">
        <h5><span className="tag lav">Pick one</span></h5>
        <div className="choices">{w.choices.map((c, i) => <button key={i} onClick={() => onSend(c)}><RichText text={c} /></button>)}</div>
      </div>
    );
  return null;
}

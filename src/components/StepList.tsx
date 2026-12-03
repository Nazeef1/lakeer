"use client";
import { TeX } from "./Math";
import type { ReadStep, StepVerdict, VerifiedStep } from "@/lib/types";

const LABEL: Record<StepVerdict, string> = { ok: "✓ holds", break: "✗ breaks", carried: "↳ carried", unchecked: "· prose" };

/** "Did I read it right?" — every line is editable before diagnosis. */
export function ConfirmList({ steps, onChange, onFocus }: {
  steps: ReadStep[];
  onChange: (id: number, text: string) => void;
  onFocus: (id: number | null) => void;
}) {
  return (
    <div className="lines">
      {steps.map((s) => (
        <div key={s.id} className={`ln ${s.legibility < 0.7 ? "low" : ""}`} onMouseEnter={() => onFocus(s.id)} onMouseLeave={() => onFocus(null)}>
          <span className="no">L{s.id}</span>
          <div>
            <input value={s.text} onChange={(e) => onChange(s.id, e.target.value)} onFocus={() => onFocus(s.id)} aria-label={`Line ${s.id}`} />
          </div>
          <span className={`verdict ${s.legibility < 0.7 ? "carried" : "unchecked"}`} title="How sure the reader is">
            {Math.round(s.legibility * 100)}%
          </span>
        </div>
      ))}
    </div>
  );
}

/** The digital copy of the notebook with the engine's verdicts. */
export function VerdictList({ steps, verdicts, breakStep, revealBreak, onFocus }: {
  steps: ReadStep[];
  verdicts: VerifiedStep[];
  breakStep: number;
  revealBreak: boolean;
  onFocus: (id: number | null) => void;
}) {
  const vm = new Map(verdicts.map((v) => [v.id, v]));
  return (
    <div className="lines">
      {steps.map((s) => {
        const v = vm.get(s.id);
        let verdict: StepVerdict = v?.verdict ?? "unchecked";
        if (s.id === breakStep) verdict = "break";
        else if (verdict === "break" && s.id > breakStep) verdict = "carried";
        const cls = s.id === breakStep ? "break" : verdict;
        return (
          <div key={s.id} className={`ln ${cls}`} onMouseEnter={() => onFocus(s.id)} onMouseLeave={() => onFocus(null)} title={v?.detail}>
            <span className="no">L{s.id}</span>
            <div className="tx">{s.latex ? <TeX src={s.latex} /> : s.text}</div>
            <span className={`verdict ${verdict}`}>{s.id === breakStep && !revealBreak ? "✗ look here" : LABEL[verdict]}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Turn a student's chat reply into claims the engine can check against the sealed key. */
import type { AnswerKey, Reading } from "./types";
import { compareClaims, normalize, splitSides } from "./verify";

export type Verdict = "match" | "partial" | "mismatch" | "unknown";

const MATH_WORDS = /^(sin|cos|tan|cot|sec|cosec|sqrt|pi|deg|log)$/i;

/** Replace ordinary words ("Is it just", "also") with a separator so only maths remains. */
function mathOnly(s: string): string {
  return s
    .replace(/\b(sin|cos|tan|cot|sec|cosec)\s*\^?\s*(\d)?\s+([A-Za-z])\b/g, (_, f, p, v) => (p ? `${f}(${v})^${p}` : `${f}(${v})`))
    .replace(/[A-Za-z]{2,}(?:_\w+)?/g, (w) => (MATH_WORDS.test(w) || /^[a-zA-Z]_\w+$/.test(w) ? w : "|"))
    .replace(/[?!:]|(?<!\d)\.(?!\d)/g, "|");
}

export function extractClaims(text: string, key: AnswerKey): string[] {
  const t = normalize(text.replace(/\$|\\\(|\\\)/g, " ").replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)").replace(/±/g, "+-"));
  const out: string[] = [];
  for (const seg of mathOnly(t).split(/[\n;|]/)) {
    // "x = 2, -4" / "x = 2 or -4" / "x = +-3" -> two claims
    const pm = seg.match(/([a-zA-Z]\w*)\s*=\s*\+-\s*([\d.]+(?:\/[\d.]+)?)/);
    if (pm) { out.push(`${pm[1]} = ${pm[2]}`, `${pm[1]} = -${pm[2]}`); continue; }
    const multi = seg.match(/([a-zA-Z]\w*)\s*=\s*(-?[\d.]+(?:\/[\d.]+)?)\s*,\s*(-?[\d.]+(?:\/[\d.]+)?)\s*$/);
    if (multi) { out.push(`${multi[1]} = ${multi[2]}`, `${multi[1]} = ${multi[3]}`); continue; }
    for (const part of seg.split(/,\s*(?=[a-zA-Z]\w*\s*=)/)) {
      const m = part.match(/[a-zA-Z0-9_().^*/+\-\s]+=[a-zA-Z0-9_().^*/+\-\s=]+/);
      if (m && /\d/.test(m[0]) && splitSides(m[0]).length >= 2) out.push(m[0].trim().replace(/[\s=]+$/, ""));
    }
  }
  // a bare value like "83" or "4/5": attach it to the key's quantity
  const nums = t.includes("=") ? null : t.match(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?/g);
  if (!out.length && nums && nums.length === 1) {
    const head = splitSides(normalize(key.finalClaims[0] || ""))[0];
    if (head) out.push(`${head} = ${nums[0]}`);
  }
  return out;
}

export function engineCheck(claims: string[], key: AnswerKey, reading: Reading) {
  const vsFinal: Verdict = compareClaims(claims, key.finalClaims, reading.bindings);
  const vsBreak: Verdict = compareClaims(claims, key.breakClaims, reading.bindings);
  let note = "No checkable maths in this reply.";
  if (claims.length) {
    if (vsFinal === "match") note = "Engine: matches the correct final answer.";
    else if (vsBreak === "match") note = "Engine: matches the corrected broken line.";
    else if (vsFinal === "partial") note = "Engine: part of the final answer is right.";
    else if (vsBreak === "mismatch" && vsFinal !== "unknown") note = "Engine: this does not match the corrected line or the answer.";
    else note = `Engine: checked ${claims.length} claim(s), inconclusive.`;
  }
  return { vsFinal, vsBreak, note, claims };
}

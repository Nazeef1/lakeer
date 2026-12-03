/**
 * Answer firewall. Every tutor message is scanned before it is sent. If it
 * contains the final answer (or the fully corrected broken line) while the
 * student is still working, the server asks the model to rewrite it, and as a
 * last resort masks the leaked part.
 */
import type { AnswerKey, Reading } from "./types";
import { normalize, splitSides } from "./verify";

const squash = (s: string) =>
  normalize(s)
    .toLowerCase()
    .replace(/\\left|\\right|\\,|\$|\\\(|\\\)/g, "")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)")
    .replace(/[\s*{}]/g, "");

/** Strings that would give the game away, in squashed form. */
export function secretsOf(key: AnswerKey, reading: Reading): string[] {
  const visible = squash(reading.question + " " + reading.steps.map((s) => s.text).join(" "));
  const out = new Set<string>();
  for (const c of key.finalClaims) {
    const sq = squash(c);
    if (sq.length >= 3 && !visible.includes(sq)) out.add(sq);
    const sides = splitSides(normalize(c));
    const rhs = sides[sides.length - 1];
    if (rhs) {
      const r = squash(rhs);
      // a bare value is only secret if it isn't already on the page and isn't trivially small
      if (r.length >= 2 && !visible.includes(r) && !/^-?\d$/.test(r)) out.add("=" + r);
    }
  }
  if (key.correctBreakLine) {
    const b = squash(key.correctBreakLine);
    if (b.length >= 5 && !visible.includes(b)) out.add(b);
    // the corrected right-hand side on its own ("4+32") also gives the fix away
    const sides = splitSides(normalize(key.correctBreakLine));
    const last = squash(sides[sides.length - 1] || "");
    if (sides.length >= 2 && last.length >= 4 && !visible.includes(last)) out.add(last);
  }
  return [...out];
}

/** Values the student has already written themselves are not secrets any more. */
export function withoutStudentSaid(secrets: string[], studentTexts: string[]): string[] {
  const said = squash(studentTexts.join(" | "));
  return secrets.filter((s) => {
    const core = s.startsWith("=") ? s.slice(1) : s;
    return !said.includes(s) && !(core.length >= 1 && said.includes(core));
  });
}

export function findLeaks(message: string, secrets: string[]): string[] {
  const m = squash(message);
  return secrets.filter((s) => {
    const i = m.indexOf(s);
    if (i < 0) return false;
    const after = m[i + s.length];
    return !(after && /[0-9.]/.test(after)); // "=83" must not match "=835"
  });
}

/** Last-resort mask: blank out any number that equals a secret value. */
export function redact(message: string, secrets: string[]): string {
  let out = message;
  for (const s of secrets) {
    const val = s.startsWith("=") ? s.slice(1) : s.split("=").pop() || "";
    if (!val) continue;
    const esc = val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![\\w.])${esc}(?![\\w.])`, "g"), "▢");
  }
  return out;
}

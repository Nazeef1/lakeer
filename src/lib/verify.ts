/**
 * The "engine": a small, deterministic maths checker built on math.js.
 *
 * The language model reads handwriting and proposes where the student broke.
 * This module does NOT trust that. It re-checks every transcribed line with
 * numbers:
 *   - numeric statements (D = 4 - 32) are evaluated in a "truth" scope built
 *     from the question, and in a "belief" scope that tracks what the student
 *     currently believes (so we can tell a fresh mistake from a line that
 *     correctly follows an earlier mistake -> CBSE-style carry-forward);
 *   - one-variable equations are compared by their real root sets (found by
 *     dense sampling + bisection + local-minimum refinement);
 *   - rewrites with free variables are checked as identities at random points.
 * Anything it can't decide is marked "unchecked" and the AI's judgement stands.
 */
import { create, all, type MathNode, type EvalFunction } from "mathjs";
import type { EngineReport, Reading, StepVerdict, VerifiedStep } from "./types";

const math = create(all, {});

const CONSTANTS = new Set(["pi", "e", "i", "Infinity", "deg", "rad", "true", "false", "tau", "phi", "PI", "E"]);
const TOL = 1e-6;

export function normalize(raw: string): string {
  let s = raw
    .replace(/[−–—]/g, "-")
    .replace(/[×·∙]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/π/g, "pi")
    .replace(/θ/g, "theta")
    .replace(/°/g, " deg")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*([a-zA-Z0-9.]+)/g, "sqrt($1)")
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\s+/g, " ")
    .trim();
  // "x = 3 or x = -3" style connectors inside a single claim
  s = s.replace(/\s+(and|or)\s+/gi, ", ");
  return s;
}

/** Split "a = b = c" into sides, ignoring ==, <=, >=, != */
export function splitSides(claim: string): string[] {
  return claim.split(/(?<![<>=!])=(?!=)/).map((x) => x.trim()).filter(Boolean);
}

function toNum(v: unknown): number {
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const o = v as any;
    if (math.isComplex(o)) return Math.abs(o.im) < 1e-9 ? o.re : NaN;
    if (math.isFraction(o) || math.isBigNumber(o)) return Number(o.valueOf());
    if (math.isUnit(o)) {
      try { return o.toNumber(); } catch { return NaN; }
    }
  }
  return NaN;
}

const parseCache = new Map<string, { node: MathNode; code: EvalFunction; free: string[] } | null>();

function parseSide(expr: string) {
  if (parseCache.has(expr)) return parseCache.get(expr)!;
  try {
    const node = math.parse(expr);
    const fnNames = new Set(
      node.filter((n) => (n as MathNode & { isFunctionNode?: boolean }).isFunctionNode === true)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((n) => (n as any).fn?.name)
        .filter(Boolean)
    );
    const free = Array.from(
      new Set(
        node
          .filter((n) => (n as MathNode & { isSymbolNode?: boolean }).isSymbolNode === true)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((n) => (n as any).name as string)
          .filter((name) => !CONSTANTS.has(name) && !fnNames.has(name))
      )
    );
    const out = { node, code: node.compile(), free };
    parseCache.set(expr, out);
    return out;
  } catch {
    parseCache.set(expr, null);
    return null;
  }
}

function evalSide(expr: string, scope: Record<string, number>): number {
  const p = parseSide(expr);
  if (!p) return NaN;
  if (p.free.some((f) => !(f in scope))) return NaN;
  try {
    return toNum(p.code.evaluate({ ...scope }));
  } catch {
    return NaN;
  }
}

const close = (a: number, b: number) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));

/** Resolve the question's known quantities, allowing them to reference each other. */
export function resolveBindings(bindings: Record<string, string>): Record<string, number> {
  const scope: Record<string, number> = {};
  const pending = Object.entries(bindings || {});
  for (let pass = 0; pass < 4 && pending.length; pass++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const [k, v] = pending[i];
      const val = evalSide(normalize(String(v)), scope);
      if (Number.isFinite(val)) {
        scope[k.trim()] = val;
        pending.splice(i, 1);
      }
    }
  }
  return scope;
}

/* ---------------- root finding for one-variable equations ---------------- */

const LO = -100, HI = 100, N = 8000;

export function realRoots(lhs: string, rhs: string, v: string, scope: Record<string, number>): number[] | null {
  const p = parseSide(`(${lhs}) - (${rhs})`);
  if (!p) return null;
  const f = (x: number) => {
    try { return toNum(p.code.evaluate({ ...scope, [v]: x })); } catch { return NaN; }
  };
  const roots: number[] = [];
  const h = (HI - LO) / N;
  let px = LO, pf = f(LO);
  const vals: number[] = [pf];
  for (let i = 1; i <= N; i++) {
    const x = LO + i * h;
    const fx = f(x);
    vals.push(fx);
    if (Number.isFinite(pf) && Number.isFinite(fx)) {
      if (fx === 0) roots.push(x);
      else if (pf !== 0 && Math.sign(pf) !== Math.sign(fx)) {
        let a = px, b = x, fa = pf;
        for (let k = 0; k < 60; k++) {
          const m = (a + b) / 2, fm = f(m);
          if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
        }
        const r = (a + b) / 2;
        if (Math.abs(f(r)) < 1e-6) roots.push(r); // reject poles like 1/x
      }
    }
    px = x; pf = fx;
  }
  // double roots: local minima of |f| that touch zero
  for (let i = 1; i < N; i++) {
    const a = Math.abs(vals[i - 1]), b = Math.abs(vals[i]), c = Math.abs(vals[i + 1]);
    if (b <= a && b <= c && b < 1e-2) {
      let lo = LO + (i - 1) * h, hi = LO + (i + 1) * h;
      for (let k = 0; k < 80; k++) {
        const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
        if (Math.abs(f(m1)) < Math.abs(f(m2))) hi = m2; else lo = m1;
      }
      const r = (lo + hi) / 2;
      if (Math.abs(f(r)) < 1e-8) roots.push(r);
    }
  }
  roots.sort((x, y) => x - y);
  const uniq: number[] = [];
  for (const r of roots) if (!uniq.length || Math.abs(uniq[uniq.length - 1] - r) > 1e-4) uniq.push(r);
  return uniq;
}

export const sameSet = (a: number[], b: number[]) =>
  a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-3 * Math.max(1, Math.abs(x)));

/* ---------------- classify a line ---------------- */

type Form =
  | { kind: "numeric"; sides: string[][] }                 // list of claims, each a chain of sides
  | { kind: "equation"; v: string; lhs: string; rhs: string }
  | { kind: "solset"; v: string; values: number[] }
  | { kind: "identity"; sides: string[] }                   // chain with free vars
  | { kind: "none" };

function classify(claims: string[], scope: Record<string, number>): Form {
  const cl = claims.map(normalize).flatMap((c) => c.split(/\s*[,;]\s*(?=[a-zA-Z_][\w]*\s*=)/)).filter((c) => c.includes("="));
  if (!cl.length) return { kind: "none" };
  if (cl.some((c) => /[<>≤≥≠]/.test(c))) return { kind: "none" };

  const chains = cl.map(splitSides).filter((s) => s.length >= 2);
  if (!chains.length) return { kind: "none" };

  const freeOf = (side: string) => (parseSide(side)?.free ?? ["?"]).filter((f) => !(f in scope));

  // solution set: every claim is "v = <constant>" for the same unbound v
  const sol = chains.every((ch) => ch.length === 2 && /^[a-zA-Z]\w*$/.test(ch[0]) && freeOf(ch[1]).length === 0);
  if (sol) {
    const vs = new Set(chains.map((ch) => ch[0]));
    const v = chains[0][0];
    if (vs.size === 1 && !(v in scope)) {
      const values = chains.map((ch) => evalSide(ch[1], scope)).filter(Number.isFinite).sort((a, b) => a - b);
      if (values.length === chains.length) return { kind: "solset", v, values };
    }
  }

  if (chains.length === 1) {
    const ch = chains[0];
    const free = Array.from(new Set(ch.flatMap(freeOf)));
    // a chain whose only unbound symbol is the head (e.g. "D = b^2-4ac") is a numeric definition
    const headDef = /^[a-zA-Z]\w*$/.test(ch[0]) && free.length === 1 && free[0] === ch[0] &&
      ch.slice(1).every((s) => freeOf(s).length === 0);
    if (free.length === 0 || headDef) return { kind: "numeric", sides: [ch] };
    if (free.length === 1 && ch.length === 2) {
      if (isIdentity(ch, scope)) return { kind: "identity", sides: ch };
      return { kind: "equation", v: free[0], lhs: ch[0], rhs: ch[1] };
    }
    return { kind: "identity", sides: ch };
  }
  // several claims (e.g. "a = 1, b = 2, c = -8")
  return { kind: "numeric", sides: chains };
}

function isIdentity(sides: string[], scope: Record<string, number>): boolean {
  const free = Array.from(new Set(sides.flatMap((s) => (parseSide(s)?.free ?? []).filter((f) => !(f in scope)))));
  let tested = 0;
  for (let t = 0; t < 12; t++) {
    const pt: Record<string, number> = { ...scope };
    free.forEach((f, j) => (pt[f] = 0.37 + 0.731 * t + 0.53 * j + Math.sin(t * 7 + j) * 0.9));
    const vals = sides.map((s) => evalSide(s, pt));
    if (vals.some((x) => !Number.isFinite(x))) continue;
    tested++;
    if (!vals.every((x) => close(x, vals[0]))) return false;
  }
  return tested >= 4;
}

/* ---------------- main entry ---------------- */

export function verifyReading(reading: Reading, answerClaims?: string[]): EngineReport {
  const truth = resolveBindings(reading.bindings || {});
  const belief: Record<string, number> = { ...truth };
  const out: VerifiedStep[] = [];

  // the question's own equation, if any, sets the "original" root set
  let origRoots: { v: string; roots: number[] } | null = null;
  for (const q of reading.questionClaims || []) {
    const f = classify([q], truth);
    if (f.kind === "equation") {
      const r = realRoots(f.lhs, f.rhs, f.v, truth);
      if (r) origRoots = { v: f.v, roots: r };
      break;
    }
  }

  let prevEq: { v: string; roots: number[] } | null = null;
  let prevVals: number[] = [];
  let firstBreak: number | null = null;
  let checked = 0;

  for (const step of reading.steps) {
    const form = classify(step.math || [], truth);
    let verdict: StepVerdict = "unchecked";
    let detail = "Prose or a form the engine doesn't check.";

    if (form.kind === "numeric") {
      const curVals: number[] = [];
      let truthOk = true, beliefOk = true, defined = false, anyCompared = false;
      for (const chain of form.sides) {
        const head = chain[0];
        const isSym = /^[a-zA-Z]\w*$/.test(head);
        const tv = chain.map((s) => evalSide(s, truth));
        const bv = chain.map((s) => evalSide(s, belief));
        curVals.push(...tv.filter(Number.isFinite), ...bv.filter(Number.isFinite));
        const tFin = tv.filter(Number.isFinite);
        if (isSym && !Number.isFinite(tv[0])) {
          // first time the student names this quantity: it is a definition
          const rest = tv.slice(1).filter(Number.isFinite);
          if (rest.length >= 2) {
            anyCompared = true;
            if (!rest.every((x) => close(x, rest[0]))) truthOk = false;
          }
          if (rest.length) {
            defined = true;
            truth[head] = rest[0];
            belief[head] = rest[rest.length - 1];
          }
          continue;
        }
        if (tFin.length >= 2) {
          anyCompared = true;
          if (!tFin.every((x) => close(x, tFin[0]))) truthOk = false;
          const bFin = bv.filter(Number.isFinite);
          if (!bFin.every((x) => close(x, bFin[0]))) beliefOk = false;
          if (isSym && !truthOk) belief[head] = tv[tv.length - 1];
        }
      }
      if (anyCompared) {
        checked++;
        if (truthOk) { verdict = "ok"; detail = "Every side evaluates to the same number."; }
        else {
          const lhsVal = curVals[0];
          const continues = curVals.some((v) => !close(v, lhsVal) && prevVals.some((p) => close(p, v)));
          if (firstBreak !== null && (beliefOk || continues)) {
            verdict = "carried";
            detail = "Wrong only because of the earlier slip; follows correctly from your previous line.";
          } else {
            verdict = "break";
            detail = "The two sides of this line are not equal.";
          }
        }
      } else if (defined) {
        verdict = "unchecked"; detail = "Introduces a named quantity.";
      }
      prevVals = curVals;
    } else if (form.kind === "equation" || form.kind === "solset") {
      const v = form.v;
      const roots = form.kind === "equation" ? realRoots(form.lhs, form.rhs, v, truth) : form.values;
      if (roots) {
        checked++;
        const eqPrev = prevEq && prevEq.v === v ? sameSet(prevEq.roots, roots) : null;
        const eqOrig = origRoots && origRoots.v === v ? sameSet(origRoots.roots, roots) : null;
        const fmt = (r: number[]) => (r.length ? r.map((x) => +x.toFixed(3)).join(", ") : "none");
        if (eqOrig === true) { verdict = "ok"; detail = `Same solutions as the question (${v} = ${fmt(roots)}).`; }
        else if (eqPrev === true) {
          verdict = firstBreak !== null ? "carried" : "ok";
          detail = firstBreak !== null ? "Correct algebra, but it inherits the earlier slip." : "Equivalent to the previous line.";
        } else if (eqOrig === null && eqPrev === null) {
          verdict = "unchecked"; detail = `Solutions of this line: ${fmt(roots)}.`;
          checked--;
        } else {
          verdict = "break";
          detail = `This line has solutions {${fmt(roots)}}, the line before had {${fmt(prevEq?.roots ?? origRoots?.roots ?? [])}}.`;
        }
        prevEq = { v, roots };
        if (!origRoots && form.kind === "equation" && out.length === 0) origRoots = { v, roots };
      }
    } else if (form.kind === "identity") {
      if (isIdentity(form.sides, truth)) { verdict = "ok"; detail = "Holds for every value tried (identity)."; checked++; }
      else { verdict = "unchecked"; detail = "Several unknowns; left to the AI."; }
    }

    if (verdict === "break" && firstBreak === null) firstBreak = step.id;
    out.push({ id: step.id, verdict, detail });
  }

  return { steps: out, firstBreak, checkedCount: checked, answerKeyOk: answerClaims ? checkAgainstQuestion(answerClaims, reading) : null };
}

/** Does the AI's own answer key satisfy the question? (guards against a wrong key) */
export function checkAgainstQuestion(claims: string[], reading: Reading): boolean | null {
  const scope = resolveBindings(reading.bindings || {});
  const f = classify(claims, scope);
  for (const q of reading.questionClaims || []) {
    const qf = classify([q], scope);
    if (qf.kind === "equation" && f.kind === "solset" && qf.v === f.v) {
      const r = realRoots(qf.lhs, qf.rhs, qf.v, scope);
      return r ? sameSet(r, f.values) : null;
    }
  }
  if (f.kind === "numeric") {
    // all claims must agree with the bound truth
    let any = false;
    for (const chain of f.sides) {
      const vals = chain.map((s) => evalSide(s, scope)).filter(Number.isFinite);
      if (vals.length >= 2) { any = true; if (!vals.every((x) => close(x, vals[0]))) return false; }
    }
    return any ? true : null;
  }
  return null;
}

/**
 * Compare what the student just typed with a target (answer key or the corrected line).
 * Returns "match" | "partial" | "mismatch" | "unknown".
 */
export function compareClaims(student: string[], target: string[], bindings: Record<string, string>): "match" | "partial" | "mismatch" | "unknown" {
  if (!student?.length || !target?.length) return "unknown";
  const scope = resolveBindings(bindings || {});
  const s = classify(student, scope), t = classify(target, scope);
  if (s.kind === "solset" && t.kind === "solset" && s.v === t.v) {
    if (sameSet(s.values, t.values)) return "match";
    return s.values.every((x) => t.values.some((y) => Math.abs(x - y) < 1e-4)) ? "partial" : "mismatch";
  }
  if (s.kind === "equation" && t.kind === "equation" && s.v === t.v) {
    const a = realRoots(s.lhs, s.rhs, s.v, scope), b = realRoots(t.lhs, t.rhs, t.v, scope);
    if (a && b) return sameSet(a, b) ? "match" : "mismatch";
  }
  const lastVal = (f: Form): Map<string, number> => {
    const m = new Map<string, number>();
    if (f.kind === "numeric") for (const ch of f.sides) {
      const v = evalSide(ch[ch.length - 1], scope);
      if (Number.isFinite(v)) m.set(ch[0].replace(/\s/g, ""), v);
    }
    return m;
  };
  const sm = lastVal(s), tm = lastVal(t);
  let hit = 0, miss = 0;
  for (const [k, v] of tm) {
    if (sm.has(k)) { if (close(sm.get(k)!, v)) hit++; else miss++; }
  }
  if (!hit && !miss) {
    // unnamed numbers: compare final values in order
    const a = [...sm.values()], b = [...tm.values()];
    if (a.length && b.length) return close(a[a.length - 1], b[b.length - 1]) ? "match" : "mismatch";
    return "unknown";
  }
  return miss ? (hit ? "partial" : "mismatch") : "match";
}

/** Used by the Rule-on-Trial widget in the browser. */
export function evalWith(expr: string, vars: Record<string, number>): number {
  return evalSide(normalize(expr), vars);
}

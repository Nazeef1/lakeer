import { generateJSON, resolveKey, errorResponse, type Part, type Turn } from "@/lib/gemini";
import { TUTOR_SCHEMA, TUTOR_SYSTEM } from "@/lib/prompts";
import { langOf } from "@/lib/i18n";
import { unseal } from "@/lib/seal";
import { planTable, transition, RUNG_INFO, RUNGS } from "@/lib/policy";
import { engineCheck, extractClaims } from "@/lib/check";
import { findLeaks, redact, secretsOf, withoutStudentSaid } from "@/lib/guard";
import { byId } from "@/lib/misconceptions";
import type {
  AnswerKey, BrainEvent, ChatMsg, Diagnosis, EngineReport, Reading, Signal, TutorState, TutorTurnResult, Widget,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface Body {
  reading: Reading; diagnosis: Diagnosis; engine: EngineReport; sealed: string;
  state: TutorState; history: ChatMsg[]; message: string; image?: string;
  lang: string; memory?: { id: string; count: number }[];
}

interface RawTurn {
  signal: Signal; why: string; studentClaims: string[]; message: string;
  widget: { type: "none" | "blank" | "choices"; template?: string; choices?: string[] };
}

const SIGNALS: Signal[] = ["fixed", "partial", "wrong", "confused", "asks_answer", "final_right", "final_wrong", "off_topic"];

function context(b: Body, key: AnswerKey, engineNote: string) {
  const d = b.diagnosis;
  const verdicts = new Map(b.engine.steps.map((s) => [s.id, s.verdict]));
  const table = planTable(b.state);
  return [
    `QUESTION: ${b.reading.question}`,
    `STUDENT'S ORIGINAL LINES:`,
    ...b.reading.steps.map((s) => `  line ${s.id}: ${s.text}   [engine: ${verdicts.get(s.id) ?? "unchecked"}]${s.id === d.breakStep ? "   <== FIRST BREAK" : ""}`),
    `BREAK: line ${d.breakStep}. Kind: ${d.kind}. Pattern: ${byId(d.misconceptionId).name}.`,
    `THE RULE THE STUDENT SILENTLY USED: ${d.studentRule}`,
    d.trial ? `RULE-TRIAL NUMBERS (the app shows a tester): ${d.trial.lhs} vs ${d.trial.rhs} with ${JSON.stringify(d.trial.suggested)}` : "",
    `WHAT WENT RIGHT: ${d.whatWentRight}`,
    `PREREQUISITE: ${d.prerequisite}`,
    `TWIN_QUESTION (exit ticket, same trap): ${d.twin?.question ?? "(none: just celebrate and wrap up)"}`,
    ``,
    `SECRET ANSWER KEY (for judging only, never write it while phase is repair/finish):`,
    `  corrected line ${d.breakStep}: ${key.correctBreakLine}`,
    `  final answer: ${key.finalText}`,
    `  full solution: ${key.correctSteps.join(" | ")}`,
    b.state.phase === "twin" ? `  exit-ticket answer: ${key.twinClaims.join(", ")}` : "",
    ``,
    `PHASE: ${b.state.phase}. CURRENT HINT LEVEL: ${RUNG_INFO[RUNGS[b.state.rung]].label}. STRUGGLE: ${b.state.struggle.toFixed(1)}/10. TIMES ASKED FOR ANSWER: ${b.state.asks}.`,
    b.memory?.length ? `STUDENT HISTORY: has made these mistakes before: ${b.memory.map((m) => `${byId(m.id).name} ×${m.count}`).join("; ")}. If relevant, mention gently that this is a pattern for them.` : "",
    ``,
    `ENGINE CHECK OF THE STUDENT'S LATEST REPLY: ${engineNote}`,
    ``,
    `PLAN (decided by code) — for the signal you choose, follow this move:`,
    ...SIGNALS.map((s) => `  if ${s}: ${table[s]}`),
  ].filter(Boolean).join("\n");
}

function historyTurns(history: ChatMsg[]): Turn[] {
  return history.slice(-14).map((m) => ({
    role: m.role === "tutor" ? "model" : "user",
    parts: [{ text: m.role === "tutor" ? `[tutor] ${m.text}` : `[student] ${m.text || "(sent a drawing)"}` }],
  }));
}

/** Heuristic signal when the model is unavailable (quota / offline). */
function fallbackSignal(text: string, ec: ReturnType<typeof engineCheck>, phase: TutorState["phase"]): Signal {
  const t = text.toLowerCase();
  if (/answer|bata|tell me|solution do|just give|uttar/.test(t)) return "asks_answer";
  if (ec.vsFinal === "match") return "final_right";
  if (ec.vsBreak === "match") return phase === "repair" ? "fixed" : "partial";
  if (/don'?t (get|understand)|samajh|confus|idk|pata nahi|kya\?|^\?+$|why/.test(t)) return "confused";
  if (ec.vsFinal === "partial" || ec.vsBreak === "partial") return "partial";
  if (ec.claims.length && phase !== "repair") return "final_wrong";
  return "wrong";
}

export async function POST(req: Request) {
  try {
    const b = (await req.json()) as Body;
    const key = unseal(b.sealed);
    const L = langOf(b.lang);
    const events: BrainEvent[] = [];
    const now = Date.now();
    const elapsed = () => Date.now() - now;

    // 1. Engine looks at whatever maths the student typed, before the model does.
    const target: AnswerKey = b.state.phase === "twin" ? { ...key, finalClaims: key.twinClaims, breakClaims: key.twinClaims } : key;
    let ec = engineCheck(extractClaims(b.message || "", target), target, b.state.phase === "twin" ? { ...b.reading, bindings: {} } : b.reading);
    if (ec.claims.length) events.push({ t: now, kind: "engine", text: ec.note });

    // 2. Model labels the reply and phrases the move the policy prescribes.
    const system = TUTOR_SYSTEM.replace("{{LANG}}", `${L.label}. ${L.instruction}`);
    const userParts: Part[] = [];
    if (b.image) {
      const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(b.image);
      if (m) userParts.push({ inline_data: { mime_type: m[1], data: m[2] } });
    }
    userParts.push({ text: `[student] ${b.message || "(see my handwritten reply in the image)"}` });

    let apiKey = "";
    try { apiKey = resolveKey(req); } catch { /* handled below via fallback */ }

    const call = async (extra = "") => {
      const contents: Turn[] = [
        { role: "user", parts: [{ text: context(b, key, ec.note) + extra }] },
        { role: "model", parts: [{ text: "Understood. I will label the reply and follow the plan." }] },
        ...historyTurns(b.history),
        { role: "user", parts: userParts },
      ];
      return generateJSON<RawTurn>({ apiKey, system, schema: TUTOR_SCHEMA, contents, temperature: 0.5, thinking: "low", timeoutMs: 22_000 });
    };

    let raw: RawTurn | null = null;
    let source: TutorTurnResult["source"] = "model";
    try {
      if (!apiKey) throw new Error("no key");
      raw = (await call()).data;

      // 3. Engine re-checks the maths the model extracted (handles drawings too).
      if (raw.studentClaims?.length) {
        const ec2 = engineCheck(raw.studentClaims, target, b.state.phase === "twin" ? { ...b.reading, bindings: {} } : b.reading);
        if (ec2.vsFinal !== "unknown" || ec2.vsBreak !== "unknown") ec = ec2;
      }
      let forced: Signal | null = null;
      const s = raw.signal;
      if (ec.vsFinal === "match" && (s === "wrong" || s === "final_wrong" || s === "partial")) forced = "final_right";
      else if (ec.vsFinal === "mismatch" && ec.vsBreak !== "match" && s === "final_right") forced = "final_wrong";
      else if (b.state.phase === "repair" && ec.vsBreak === "match" && (s === "wrong" || s === "partial")) forced = "fixed";
      else if (b.state.phase === "repair" && ec.vsBreak === "mismatch" && ec.vsFinal !== "match" && s === "fixed") forced = "wrong";
      if (forced) {
        events.push({ t: now, kind: "engine", text: `Engine overruled the model: "${s}" → "${forced}"` });
        const p = transition(b.state, forced);
        if (elapsed() < 28_000) {
          raw = (await call(`\n\nTHE SIGNAL IS ALREADY DECIDED BY THE ENGINE: ${forced}. Use exactly this signal and follow this move: ${p.move}`)).data;
        } else if (p.state.phase === "repair") {
          raw.message = b.diagnosis.ladder[RUNGS.indexOf(p.rung)] || raw.message;
        }
        raw.signal = forced;
      }
    } catch (err) {
      // 4. Graceful degradation: pre-written ladder + heuristics.
      source = "fallback";
      const sig = fallbackSignal(b.message || "", ec, b.state.phase);
      const p = transition(b.state, sig);
      const idx = RUNGS.indexOf(p.rung);
      const text =
        p.state.phase === "repair"
          ? (p.rung === "root" ? b.diagnosis.prerequisite : b.diagnosis.ladder[idx] || RUNG_INFO[p.rung].label)
          : p.state.phase === "finish" ? `Yes! Line ${b.diagnosis.breakStep} is fixed. Now carry that corrected value through your remaining lines: what final answer do you get?`
          : p.state.phase === "twin" ? `Correct! One quick check, same trap with new numbers: ${b.diagnosis.twin?.question ?? ""}`
          : "Well done. You found and fixed it yourself. Your teacher's note is ready.";
      raw = { signal: sig, why: `Fallback (${(err as Error).message.slice(0, 60)})`, studentClaims: [], message: text, widget: { type: p.rung === "blank" ? "blank" : "none", template: p.rung === "blank" ? b.diagnosis.ladder[4] : undefined } };
      events.push({ t: now, kind: "info", text: "Model unavailable → used pre-written hint ladder" });
    }

    if (!SIGNALS.includes(raw.signal)) raw.signal = "wrong";
    const plan = transition(b.state, raw.signal);
    events.push({ t: now, kind: "signal", text: `Why: ${raw.why}` }, ...plan.events);

    // 5. Answer firewall.
    let message = raw.message || "";
    if (plan.state.phase !== "done") {
      const secrets = withoutStudentSaid(secretsOf(key, b.reading), [...b.history.filter((m) => m.role === "student").map((m) => m.text), b.message || ""]);
      let leaks = findLeaks(message, secrets);
      if (leaks.length && source === "model" && elapsed() < 32_000) {
        plan.state.firewallBlocks++;
        events.push({ t: now, kind: "firewall", text: `Firewall caught the answer in a draft → regenerated` });
        try {
          const again = await call(`\n\nYOUR PREVIOUS DRAFT REVEALED THE ANSWER ("${leaks.join('", "')}"). Signal is ${raw.signal}. Rewrite the message WITHOUT it.`);
          message = again.data.message;
          leaks = findLeaks(message, secrets);
        } catch { /* fall through to redaction */ }
      }
      if (leaks.length) {
        message = redact(message, leaks);
        events.push({ t: now, kind: "firewall", text: "Firewall masked a leaked value" });
      }
    }

    // 6. Widget.
    let widget: Widget | null = null;
    if (plan.state.phase === "repair" && plan.rung === "trial" && b.diagnosis.trial) widget = { type: "trial", trial: b.diagnosis.trial };
    else if (raw.widget?.type === "blank" && raw.widget.template) widget = { type: "blank", template: raw.widget.template };
    else if (raw.widget?.type === "choices" && raw.widget.choices?.length) widget = { type: "choices", choices: raw.widget.choices.slice(0, 3) };

    const result: TutorTurnResult = {
      message, signal: raw.signal, rung: plan.rung, widget, state: plan.state, events, source,
      engineNote: ec.claims.length ? ec.note : undefined,
    };
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}


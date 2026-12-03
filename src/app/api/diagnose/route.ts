import { errorResponse, generateJSON, resolveKey } from "@/lib/gemini";
import { DIAGNOSE_SCHEMA, DIAGNOSE_SYSTEM } from "@/lib/prompts";
import { langOf } from "@/lib/i18n";
import { verifyReading, checkAgainstQuestion } from "@/lib/verify";
import { seal } from "@/lib/seal";
import { findLeaks, redact, secretsOf } from "@/lib/guard";
import { byId } from "@/lib/misconceptions";
import type { AnswerKey, Diagnosis, EngineReport, Reading, RuleTrial } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface RawDiag {
  correctSolution: string[]; finalClaims: string[]; finalText: string;
  breakStep: number; kind: Diagnosis["kind"]; misconceptionId: string; studentRule: string;
  trial: { rule: string; lhs: string; rhs: string; vars: string[]; suggested: { name: string; value: number }[] } | null;
  ladder: string[]; correctBreakLine: string; breakClaims: string[];
  marks: { total: number; before: number; rationale: string };
  whatWentRight: string; prerequisite: string;
  twin: { question: string; claims: string[] }; summary: string;
}

function describe(reading: Reading) {
  return [
    `QUESTION: ${reading.question}`,
    `QUESTION CLAIMS (math.js): ${JSON.stringify(reading.questionClaims)}`,
    `KNOWN VALUES: ${JSON.stringify(reading.bindings)}`,
    `STUDENT'S LINES (confirmed by the student):`,
    ...reading.steps.map((s) => `  line ${s.id}: ${s.text}    [math.js: ${JSON.stringify(s.math)}]`),
    `STUDENT'S FINAL ANSWER: ${reading.studentFinal || "(none)"}`,
  ].join("\n");
}

export async function POST(req: Request) {
  try {
    const apiKey = resolveKey(req);
    const { reading, lang, memory } = (await req.json()) as {
      reading: Reading; lang: string; memory?: { id: string; count: number }[];
    };
    const L = langOf(lang);
    const system = DIAGNOSE_SYSTEM.replace("{{LANG}}", `${L.label}. ${L.instruction}`);
    const mem = memory?.length
      ? `\nTHIS STUDENT'S PAST MISTAKES (from earlier sessions): ${memory.map((m) => `${byId(m.id).name} ×${m.count}`).join("; ")}. If this is the same pattern again, say so in summary.`
      : "";

    // The engine first: what does pure maths say about the student's lines?
    const engineFirst = verifyReading(reading);
    const engineHint = engineFirst.firstBreak
      ? `\nSYMBOLIC ENGINE NOTE: a numeric check found that line ${engineFirst.firstBreak} is not mathematically consistent with what came before. Verify this yourself.`
      : "";

    let raw: RawDiag | null = null, model = "", ms = 0;
    let feedback = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await generateJSON<RawDiag>({
        apiKey, system, schema: DIAGNOSE_SCHEMA, temperature: 0.2, timeoutMs: 45_000,
        contents: [{ role: "user", parts: [{ text: describe(reading) + mem + engineHint + feedback }] }],
      });
      raw = res.data; model = res.model; ms += res.ms;
      // Self-check: does the model's own answer satisfy the question?
      const ok = checkAgainstQuestion(raw.finalClaims || [], reading);
      if (ok !== false || ms > 22_000) break; // no time for a second opinion inside the 60 s limit
      feedback = `\n\nCORRECTION NEEDED: your previous finalClaims ${JSON.stringify(raw.finalClaims)} do NOT satisfy the question when substituted back. Solve again carefully.`;
    }
    if (!raw) throw new Error("No diagnosis");

    // Reconcile the model's break line with the engine's.
    const engine: EngineReport = verifyReading(reading, raw.finalClaims);
    const aiBreak = Math.max(1, Math.min(reading.steps.length, raw.breakStep || 1));
    let breakStep = aiBreak;
    let consensus: Diagnosis["consensus"] = "ai-only";
    if (engine.firstBreak !== null) {
      if (engine.firstBreak === aiBreak) consensus = "agree";
      else if (engine.firstBreak < aiBreak) { breakStep = engine.firstBreak; consensus = "engine-overrode"; }
      else consensus = "ai-only"; // engine saw a later inconsistency; the model found an earlier conceptual break
    }

    const key: AnswerKey = {
      finalClaims: raw.finalClaims || [],
      finalText: raw.finalText || "",
      correctSteps: raw.correctSolution || [],
      correctBreakLine: raw.correctBreakLine || "",
      breakClaims: raw.breakClaims || [],
      twinClaims: raw.twin?.claims || [],
    };

    // The pre-written ladder goes to the browser, so it must not leak the answer either.
    const secrets = secretsOf(key, reading);
    const ladder = (raw.ladder || []).slice(0, 5).map((h) => (findLeaks(h, secrets).length ? redact(h, secrets) : h));

    const t = raw.trial;
    const trial: RuleTrial | null = t && t.lhs && t.rhs
      ? { rule: t.rule, lhs: t.lhs, rhs: t.rhs, vars: t.vars || [], suggested: Object.fromEntries((t.suggested || []).map((s) => [s.name, s.value])) }
      : null;

    const diagnosis: Diagnosis = {
      breakStep, aiBreakStep: aiBreak, consensus,
      kind: raw.kind, misconceptionId: raw.misconceptionId || "other",
      summary: raw.summary, studentRule: raw.studentRule, trial,
      whatWentRight: raw.whatWentRight,
      marks: raw.marks || { total: 3, before: 1, rationale: "" },
      ladder, prerequisite: raw.prerequisite,
      twin: raw.twin?.question ? { question: raw.twin.question } : null,
    };

    return Response.json({ diagnosis, engine, sealed: seal(key), model, ms });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Simulated students for the autopilot demo (and for scripts/eval.ts).
 * The simulator never sees the answer key: only the question, its own lines
 * and the conversation, exactly like a real student.
 */
import { errorResponse, generateJSON, resolveKey } from "@/lib/gemini";
import { PERSONAS, SIM_SCHEMA, SIM_SYSTEM } from "@/lib/prompts";
import { langOf } from "@/lib/i18n";
import type { ChatMsg, Reading } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const apiKey = resolveKey(req);
    const { persona, reading, history, lang } = (await req.json()) as {
      persona: string; reading: Reading; history: ChatMsg[]; lang: string;
    };
    const P = PERSONAS[persona] ?? PERSONAS.quick;
    const L = langOf(lang);
    const tutorTurns = history.filter((m) => m.role === "tutor").length;
    const transcript = history
      .slice(-12)
      .map((m) => `${m.role === "tutor" ? "TUTOR" : "YOU"}: ${m.text}${m.widget?.type === "blank" ? `  [fill-in: ${m.widget.template}]` : ""}${m.widget?.type === "choices" ? `  [options: ${m.widget.choices?.join(" | ")}]` : ""}${m.widget?.type === "trial" ? `  [a tester shows: ${m.widget.trial?.lhs} vs ${m.widget.trial?.rhs} with ${JSON.stringify(m.widget.trial?.suggested)}]` : ""}`)
      .join("\n");
    const { data } = await generateJSON<{ message: string }>({
      apiKey,
      system: SIM_SYSTEM.replace("{{LANG}}", `${L.label}. ${L.instruction}`) + "\n\nYOUR CHARACTER:\n" + P.prompt,
      schema: SIM_SCHEMA,
      temperature: 0.8,
      thinking: "low",
      timeoutMs: 20_000,
      contents: [{
        role: "user",
        parts: [{
          text: [
            `HOMEWORK QUESTION: ${reading.question}`,
            `YOUR WORKING (as you wrote it):`,
            ...reading.steps.map((s) => `  line ${s.id}: ${s.text}`),
            ``,
            `The tutor has spoken ${tutorTurns} time(s) so far. Conversation:`,
            transcript,
            ``,
            `Write your next message.`,
          ].join("\n"),
        }],
      }],
    });
    return Response.json({ message: data.message, name: P.name });
  } catch (e) {
    return errorResponse(e);
  }
}

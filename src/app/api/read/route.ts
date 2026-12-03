import { errorResponse, generateJSON, resolveKey, ModelError } from "@/lib/gemini";
import { READ_SCHEMA, READ_SYSTEM } from "@/lib/prompts";
import type { Box, Reading } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface RawRead {
  isMath: boolean;
  question: string; questionLatex: string; questionClaims: string[];
  topic: string; chapter: string;
  steps: { id: number; text: string; latex: string; math: string[]; box: number[]; legibility: number }[];
  studentFinal: string;
  bindings: { name: string; expr: string }[];
  language: string; notes: string;
}

export async function POST(req: Request) {
  try {
    const apiKey = resolveKey(req);
    const { image } = (await req.json()) as { image: string };
    const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(image || "");
    if (!m) throw new ModelError("Please upload a photo (JPG/PNG).", 400);

    const { data, model, ms } = await generateJSON<RawRead>({
      apiKey,
      system: READ_SYSTEM,
      schema: READ_SCHEMA,
      temperature: 0.1,
      thinking: "low",      // transcription is perception, not reasoning: much faster
      timeoutMs: 26_000,
      contents: [{
        role: "user",
        parts: [
          { inline_data: { mime_type: m[1], data: m[2] } },
          { text: "Transcribe this notebook page as specified. Remember: copy mistakes exactly as written." },
        ],
      }],
    });

    if (!data.isMath || !data.steps?.length) {
      return Response.json({ error: "I couldn't find a maths attempt in this photo. Try a clearer, closer photo of your working." }, { status: 422 });
    }

    const reading: Reading = {
      question: data.question || "",
      questionLatex: data.questionLatex || data.question || "",
      questionClaims: data.questionClaims || [],
      topic: data.topic || "",
      chapter: data.chapter || "",
      studentFinal: data.studentFinal || "",
      language: data.language || "",
      notes: data.notes || "",
      bindings: Object.fromEntries((data.bindings || []).filter((b) => b.name && b.expr).map((b) => [b.name.trim(), b.expr])),
      steps: data.steps.map((s, i) => ({
        id: i + 1,
        text: s.text,
        latex: s.latex || s.text,
        math: s.math || [],
        legibility: Math.max(0, Math.min(1, s.legibility ?? 0.8)),
        box: Array.isArray(s.box) && s.box.length === 4 && s.box.every((n) => Number.isFinite(n))
          ? (s.box.map((n) => Math.max(0, Math.min(1000, Math.round(n)))) as Box)
          : null,
      })),
    };
    return Response.json({ reading, model, ms });
  } catch (e) {
    return errorResponse(e);
  }
}

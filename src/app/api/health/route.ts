import { candidateModels } from "@/lib/gemini";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const byok = req.headers.get("x-gemini-key")?.trim();
  const key = byok || process.env.GEMINI_API_KEY?.trim();
  if (!key) return Response.json({ ok: false, serverKey: false, model: null });
  const models = await candidateModels(key);
  return Response.json({ ok: true, serverKey: !!process.env.GEMINI_API_KEY, byok: !!byok, model: models[0] });
}

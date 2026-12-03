/**
 * Thin client for the Gemini REST API (no SDK: easier to read and explain).
 *  - picks the newest available "flash" model automatically (override with GEMINI_MODEL)
 *  - asks for JSON that follows a schema
 *  - falls back to the next model on rate limits / overload (free tier friendly)
 *  - accepts a per-request key (x-gemini-key header) so reviewers can bring their own
 */

const API = "https://generativelanguage.googleapis.com/v1beta";

export class ModelError extends Error {
  constructor(message: string, public status = 500) { super(message); }
}

export type Part =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } };

export interface Turn { role: "user" | "model"; parts: Part[] }

let modelCache: { at: number; key: string; list: string[] } | null = null;

const FALLBACKS = ["gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest", "gemini-flash-lite-latest"];

// models that just failed with overload/quota are skipped for a short while
const cooldown = new Map<string, number>();
const COOL_MS = 90_000;
let lastGood: string | null = null;

function rankFlash(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)-flash(-lite)?(-preview)?/);
  if (!m) return -1;
  let score = parseFloat(m[1]) * 100;
  if (m[2]) score -= 30;   // lite = faster but weaker at handwriting
  if (m[3]) score -= 5;    // prefer stable over preview of the same version
  return score;
}

export async function candidateModels(apiKey: string): Promise<string[]> {
  const forced = process.env.GEMINI_MODEL?.trim();
  const tail = FALLBACKS;
  if (modelCache && modelCache.key === apiKey.slice(-6) && Date.now() - modelCache.at < 30 * 60_000) {
    return forced ? [forced, ...modelCache.list.filter((m) => m !== forced)] : modelCache.list;
  }
  let list: string[] = [];
  try {
    const r = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
    if (r.ok) {
      const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      list = (j.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?(-preview)?$/.test(n))
        .sort((a, b) => rankFlash(b) - rankFlash(a));
    }
  } catch { /* offline: use fallbacks */ }
  const merged = Array.from(new Set([...list.slice(0, 8), ...tail]));
  modelCache = { at: Date.now(), key: apiKey.slice(-6), list: merged };
  return forced ? [forced, ...merged.filter((m) => m !== forced)] : merged;
}

export function resolveKey(req: Request): string {
  const byok = req.headers.get("x-gemini-key")?.trim();
  const key = byok || process.env.GEMINI_API_KEY?.trim() || "";
  if (!key) throw new ModelError("No Gemini API key configured. Add GEMINI_API_KEY on the server or paste your own key in Settings.", 401);
  return key;
}

function extractJSON(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  try { return JSON.parse(t); } catch { /* try to find the outermost object */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new ModelError("Model returned something that isn't JSON.", 502);
}

export interface CallOpts {
  apiKey: string;
  system: string;
  contents: Turn[];
  schema?: object;
  temperature?: number;
  thinking?: "low" | "default";
  timeoutMs?: number;
}

export interface CallResult<T> { data: T; model: string; ms: number }

export async function generateJSON<T>(o: CallOpts): Promise<CallResult<T>> {
  const models = await candidateModels(o.apiKey);
  let lastErr: ModelError | null = null;
  const t0 = Date.now();
  const ready = models.filter((m) => (cooldown.get(m) ?? 0) < t0);
  let order = ready.length ? ready : models;
  // sticky winner: the model that answered last time goes first
  if (lastGood && order.includes(lastGood) && !process.env.GEMINI_MODEL) order = [lastGood, ...order.filter((m) => m !== lastGood)];
  const BUDGET = 54_000; // stay under the 60 s serverless limit
  const keep = (e: ModelError) => { if (!lastErr || lastErr.status === 404 || e.status !== 404) lastErr = e; };
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      // everything was busy: breathe, then try once more (skipping models that don't exist for this key)
      if (BUDGET - (Date.now() - t0) < 15_000) break;
      await new Promise((r) => setTimeout(r, 2500));
      order = models.filter((m) => (cooldown.get(m) ?? 0) < Date.now() + COOL_MS);
    }
    for (const model of order.slice(0, 8)) {
    const left = BUDGET - (Date.now() - t0);
    if (left < 4_000) break;
    const generationConfig: Record<string, unknown> = {
      temperature: o.temperature ?? 0.4,
      responseMimeType: "application/json",
    };
    if (o.schema) generationConfig.responseJsonSchema = o.schema;
    if (o.thinking === "low") {
      if (/2\.5/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: /lite/.test(model) ? 0 : 256 };
      else if (/^gemini-[3-9]/.test(model)) generationConfig.thinkingConfig = { thinkingLevel: "low" };
    }
    const body = {
      systemInstruction: { parts: [{ text: o.system }] },
      contents: o.contents,
      generationConfig,
    };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(o.timeoutMs ?? 30_000, left));
    try {
      const r = await fetch(`${API}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": o.apiKey },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const txt = await r.text();
        // schema feature not supported by this model -> retry once without schema
        if (r.status === 400 && o.schema && /responseJsonSchema|response_json_schema|thinking/i.test(txt)) {
          const res = await generateJSON<T>({ ...o, schema: undefined, thinking: "default" });
          return res;
        }
        const err = new ModelError(`Gemini ${model} ${r.status}: ${txt.slice(0, 300)}`, r.status);
        if ([429, 500, 503, 504, 404].includes(r.status)) { keep(err); cooldown.set(model, Date.now() + (r.status === 404 ? 3_600_000 : COOL_MS)); continue; } // try the next model
        throw err;
      }
      const j = await r.json();
      const text: string = (j.candidates?.[0]?.content?.parts || [])
        .filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought)
        .map((p: { text: string }) => p.text)
        .join("");
      if (!text) {
        keep(new ModelError(`Gemini ${model} returned no text (${j.candidates?.[0]?.finishReason || "unknown"})`, 502));
        continue;
      }
      let data: T;
      try { data = extractJSON(text) as T; } catch (pe) { keep(pe as ModelError); continue; }
      lastGood = model;
      return { data, model, ms: Date.now() - t0 };
    } catch (e) {
      if (e instanceof ModelError && ![429, 500, 502, 503, 504, 404].includes(e.status)) throw e;
      cooldown.set(model, Date.now() + COOL_MS);
      keep(e instanceof ModelError ? e : new ModelError(`Gemini ${model}: ${(e as Error).message}`, 504));
    } finally {
      clearTimeout(timer);
    }
  }
  }
  throw lastErr ?? new ModelError("No model available", 503);
}

export function errorResponse(e: unknown) {
  const err = e instanceof ModelError ? e : new ModelError((e as Error)?.message || "Unknown error");
  const friendly =
    err.status === 429 ? "The free AI quota is busy right now. Wait a minute, or add your own free Gemini key in Settings." :
    err.status === 401 ? err.message :
    err.message;
  return Response.json({ error: friendly, detail: err.message }, { status: err.status >= 400 && err.status < 600 ? err.status : 500 });
}

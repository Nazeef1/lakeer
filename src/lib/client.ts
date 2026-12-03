"use client";
// Browser-side helpers: image prep, API calls, local memory.

export const KEY_STORE = "lakeer.key";
export const DIARY_STORE = "lakeer.diary";

export function userKey(): string {
  try { return localStorage.getItem(KEY_STORE) || ""; } catch { return ""; }
}

export async function api<T>(path: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const k = userKey();
  if (k) headers["x-gemini-key"] = k;
  const r = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}

/** Downscale + re-encode a photo so uploads stay small (phones produce 5-12 MB images). */
export async function prepareImage(src: Blob | string, maxSide = 1600): Promise<string> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Could not open that image."));
    i.src = url;
  });
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  if (typeof src !== "string") URL.revokeObjectURL(url);
  return c.toDataURL("image/jpeg", 0.86);
}

/* ---------- Mistake Diary: remembers patterns across sessions, on this device only ---------- */

export interface DiaryEntry {
  id: string;           // misconception id
  at: number;
  question: string;
  resolved: boolean;
  rungs: string[];
  turns: number;
}

export function readDiary(): DiaryEntry[] {
  try { return JSON.parse(localStorage.getItem(DIARY_STORE) || "[]"); } catch { return []; }
}

export function writeDiary(e: DiaryEntry) {
  const all = readDiary();
  all.unshift(e);
  localStorage.setItem(DIARY_STORE, JSON.stringify(all.slice(0, 60)));
}

export function diaryCounts(): { id: string; count: number }[] {
  const m = new Map<string, number>();
  for (const e of readDiary()) m.set(e.id, (m.get(e.id) || 0) + 1);
  return [...m.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}

/* ---------- voice ---------- */

export function speak(text: string, lang: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const clean = text.replace(/\$([^$]+)\$/g, "$1").replace(/\\[a-z]+/g, " ").replace(/[{}^_]/g, " ");
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = lang;
  const v = speechSynthesis.getVoices().find((x) => x.lang === lang) || speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang.slice(0, 2)));
  if (v) u.voice = v;
  u.rate = 0.98;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

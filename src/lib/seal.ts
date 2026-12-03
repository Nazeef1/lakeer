/**
 * The answer key is encrypted (AES-256-GCM) before it leaves the server.
 * The browser holds an opaque token and sends it back with every turn, so the
 * server stays stateless (works on serverless) and the correct answer is never
 * sitting in the page for a curious student to find in DevTools.
 */
import crypto from "node:crypto";
import type { AnswerKey } from "./types";

// Bundled sample sessions (public/cache) are sealed with this fixed secret so the
// offline fallback works on any deployment. Only used for the public demo samples.
export const SAMPLE_SECRET = "lakeer-public-sample-cache";

function key(secret?: string): Buffer {
  const s = secret || process.env.SEAL_SECRET || process.env.GEMINI_API_KEY || "lakeer-dev-only-secret";
  return crypto.createHash("sha256").update("lakeer:" + s).digest();
}

export function seal(data: AnswerKey, secret?: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

function open(token: string, k: Buffer): AnswerKey {
  const raw = Buffer.from(token, "base64url");
  const d = crypto.createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  const out = Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  return JSON.parse(out) as AnswerKey;
}

export function unseal(token: string): AnswerKey {
  try { return open(token, key()); } catch { return open(token, key(SAMPLE_SECRET)); }
}

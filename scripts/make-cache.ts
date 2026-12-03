/**
 * Saves a live read + diagnosis of each bundled sample to public/cache so the
 * demo keeps working when the free AI quota is exhausted.
 * Usage: (dev server running) npx tsx scripts/make-cache.ts http://localhost:3000
 */
import fs from "node:fs";
import { seal, unseal, SAMPLE_SECRET } from "../src/lib/seal";

const BASE = process.argv[2] || "http://localhost:3000";
const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
for (const line of env.split(/\r?\n/)) { const m = line.match(/^(\w+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim(); }

const post = async (p: string, body: unknown) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${p}: ${j.error}`);
  return j;
};

(async () => {
  fs.mkdirSync("public/cache", { recursive: true });
  for (const id of (process.argv[3] || "real-discriminant,real-binomial,ap,trig").split(",")) {
    const file = fs.readdirSync("public/samples").find((f) => f.startsWith(id + "."))!;
    const img = fs.readFileSync(`public/samples/${file}`).toString("base64");
    const read = await post("/api/read", { image: `data:image/${file.endsWith(".png") ? "png" : "jpeg"};base64,${img}` });
    fs.writeFileSync(`public/cache/${id}.read.json`, JSON.stringify({ reading: read.reading }, null, 1));
    const d = await post("/api/diagnose", { reading: read.reading, lang: "en", memory: [] });
    const resealed = seal(unseal(d.sealed), SAMPLE_SECRET);
    fs.writeFileSync(`public/cache/${id}.diagnose.json`, JSON.stringify({ diagnosis: d.diagnosis, engine: d.engine, sealed: resealed }, null, 1));
    console.log(id, "break line", d.diagnosis.breakStep, d.diagnosis.consensus, d.model);
  }
})().catch((e) => { console.error(e); process.exit(1); });

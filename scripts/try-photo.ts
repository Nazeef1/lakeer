/**
 * Runs one photo through read -> diagnose and prints what the app sees.
 * Usage: npx tsx scripts/try-photo.ts http://localhost:3000 public/samples/sample1.jpeg
 */
import fs from "node:fs";
const [, , BASE = "http://localhost:3000", file] = process.argv;
const post = async (p: string, body: unknown) => {
  const t = Date.now();
  const r = await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${p}: ${j.error}`);
  console.log(`${p} ${((Date.now() - t) / 1000).toFixed(1)}s via ${j.model}`);
  return j;
};
(async () => {
  const mime = file.endsWith(".png") ? "image/png" : "image/jpeg";
  const { reading } = await post("/api/read", { image: `data:${mime};base64,${fs.readFileSync(file).toString("base64")}` });
  console.log("Q:", reading.question, "| claims:", JSON.stringify(reading.questionClaims), "| bindings:", JSON.stringify(reading.bindings));
  for (const s of reading.steps) console.log(`  L${s.id} ${s.text.padEnd(34)} ${JSON.stringify(s.math)} legib=${s.legibility} box=${JSON.stringify(s.box)}`);
  const d = await post("/api/diagnose", { reading, lang: "en", memory: [] });
  const g = d.diagnosis;
  console.log(`BREAK line ${g.breakStep} (ai ${g.aiBreakStep}, ${g.consensus}) kind=${g.kind} id=${g.misconceptionId}`);
  console.log("rule:", g.studentRule, "| trial:", JSON.stringify(g.trial));
  console.log("engine:", d.engine.steps.map((s: { id: number; verdict: string }) => `${s.id}:${s.verdict}`).join(" "), "keyOk:", d.engine.answerKeyOk);
  g.ladder.forEach((h: string, i: number) => console.log(`  rung${i + 1}: ${h}`));
  fs.mkdirSync("eval/try", { recursive: true });
  fs.writeFileSync(`eval/try/${file.split(/[\/]/).pop()}.json`, JSON.stringify({ reading, ...d }, null, 1));
})().catch((e) => { console.error(e.message); process.exit(1); });

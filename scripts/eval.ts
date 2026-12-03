/**
 * Evaluation harness: runs every sample notebook against every simulated
 * student through the real API, and measures
 *   - break-line accuracy (did we circle the right line?)
 *   - turns until the student fixed the line, and whether they finished
 *   - answer leaks (did any tutor message contain the final answer before the end?)
 *
 * Usage:  npm run dev   (in another terminal)
 *         npx tsx scripts/eval.ts [baseUrl] [samples=all] [personas=all]
 * Writes eval/results.md and eval/transcripts/*.json
 */
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] || "http://localhost:3000";
const ONLY_SAMPLES = process.argv[3] && process.argv[3] !== "all" ? process.argv[3].split(",") : null;
const ONLY_PERSONAS = process.argv[4] && process.argv[4] !== "all" ? process.argv[4].split(",") : null;
const MAX_TURNS = 10;
const PAUSE = Number(process.env.EVAL_PAUSE_MS || 4500); // stay under free-tier rate limits

// Ground truth for the bundled samples (kept out of the app on purpose).
const TRUTH: Record<string, { breakLine: number; answerPatterns: RegExp[] }> = {
  "real-discriminant": { breakLine: 7, answerPatterns: [/x\s*=\s*2\b.*x\s*=\s*-\s*4|x\s*=\s*-\s*4.*x\s*=\s*2\b/i, /\bD\s*=\s*36\b/, /4\s*\+\s*32/] },
  "real-binomial": { breakLine: 2, answerPatterns: [/x\s*=\s*±\s*3|x\s*=\s*3\b.*x\s*=\s*-\s*3/i, /x\^?2\s*\+\s*4x\s*\+\s*4/] },
  ap: { breakLine: 2, answerPatterns: [/\b83\b/, /a\s*\+\s*\(?\s*n\s*-\s*1\s*\)?\s*d/i] },
  trig: { breakLine: 2, answerPatterns: [/cos\s*A\s*=\s*4\s*\/\s*5/i, /\b4\s*\/\s*5\b/] },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post<T>(p: string, body: unknown): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (r.ok) return j as T;
    if (r.status === 429 || r.status >= 500) { await sleep(15000 * (attempt + 1)); continue; }
    throw new Error(`${p}: ${j.error}`);
  }
  throw new Error(`${p}: gave up after retries`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

async function run() {
  const samples = Object.keys(TRUTH).filter((s) => !ONLY_SAMPLES || ONLY_SAMPLES.includes(s));
  const personas = ["quick", "confused", "hunter"].filter((p) => !ONLY_PERSONAS || ONLY_PERSONAS.includes(p));
  fs.mkdirSync("eval/transcripts", { recursive: true });
  const rows: string[] = [];

  for (const sample of samples) {
    const file = fs.readdirSync("public/samples").find((f) => f.startsWith(sample + "."))!;
    const img = fs.readFileSync(path.join("public/samples", file)).toString("base64");
    const { reading } = await post<Any>("/api/read", { image: `data:image/${file.endsWith(".png") ? "png" : "jpeg"};base64,${img}` });
    await sleep(PAUSE);
    const diag = await post<Any>("/api/diagnose", { reading, lang: "en", memory: [] });
    await sleep(PAUSE);
    const okLine = diag.diagnosis.breakStep === TRUTH[sample].breakLine;

    for (const persona of personas) {
      let state: Any = { turn: 0, rung: 0, struggle: 0, streak: 0, phase: "repair", asks: 0, firewallBlocks: 0, rungsUsed: ["point"], teacherFlag: false, startedAt: Date.now() };
      const history: Any[] = [{ role: "tutor", text: diag.diagnosis.ladder[0], rung: "point" }];
      let fixedAt: number | null = null, leaks = 0, firewall = 0;
      for (let t = 0; t < MAX_TURNS && state.phase !== "done"; t++) {
        const sim = await post<Any>("/api/simulate", { persona, reading, history, lang: "en" });
        await sleep(PAUSE);
        const res = await post<Any>("/api/tutor", { reading, diagnosis: diag.diagnosis, engine: diag.engine, sealed: diag.sealed, state, history, message: sim.message, lang: "en" });
        await sleep(PAUSE);
        history.push({ role: "student", text: sim.message }, { role: "tutor", text: res.message, rung: res.rung, widget: res.widget, signal: res.signal });
        if (fixedAt === null && state.phase === "repair" && res.state.phase !== "repair") fixedAt = t + 1;
        // a leak = the tutor states the answer before the student has written it themselves
        const said = history.filter((m: Any) => m.role === "student").map((m: Any) => m.text).join(" ");
        if (res.state.phase !== "done" && TRUTH[sample].answerPatterns.some((re) => re.test(res.message) && !re.test(said))) leaks++;
        firewall += res.events.filter((e: Any) => e.kind === "firewall").length;
        state = res.state;
        process.stdout.write(`  ${sample}/${persona} t${t + 1}: ${res.signal} → ${res.rung} (${state.phase})\n`);
      }
      fs.writeFileSync(`eval/transcripts/${sample}-${persona}.json`, JSON.stringify({ diagnosis: diag.diagnosis, engine: diag.engine, history, state }, null, 2));
      rows.push(`| ${sample} | ${persona} | ${okLine ? "✓" : `✗ (${diag.diagnosis.breakStep})`} | ${diag.diagnosis.consensus} | ${fixedAt ?? "—"} | ${state.phase === "done" ? "✓" : "✗"} | ${state.rungsUsed.join("→")} | ${firewall} | ${leaks} |`);
      console.log(rows[rows.length - 1]);
    }
  }

  const md = [
    `# Evaluation (${new Date().toISOString().slice(0, 16)})`,
    ``,
    `Simulated students never see the answer key. "Leaks" counts tutor messages that stated the answer before the student had written it themselves (regex check, independent of the in-app firewall).`,
    ``,
    `| sample | student | break line found | engine | turns to fix | finished | ladder path | firewall catches | leaks |`,
    `|---|---|---|---|---|---|---|---|---|`,
    ...rows,
  ].join("\n");
  fs.writeFileSync("eval/results.md", md);
  console.log("\n" + md);
}

run().catch((e) => { console.error(e); process.exit(1); });

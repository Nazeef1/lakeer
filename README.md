# Lakeer · लकीर

**Find the line where your thinking broke.**

Lakeer is an AI maths tutor for Class 10 students. A student uploads a photo of a question and their handwritten attempt. Lakeer reads it, **circles the exact line where the reasoning first went wrong on the student's own photo**, works out *which rule the student silently believed*, and coaches them to repair that line themselves. It never prints the solution.

- **Live demo:** https://lakeer-gold.vercel.app
- **Demo video:** https://www.loom.com/share/38b0ffeb47124e9ead4cb61e4fbb5d42

![Workbench: the broken line circled on the student's own page, the tutor, and the tutor's reasoning](docs/workbench.jpg)

---

![Teacher's note](docs/teachers-note.jpg)

## The idea in one paragraph

A good teacher doesn't re-solve the problem in red ink. They tap one line in the notebook and ask *"what happened here?"* Lakeer is built around that moment. Most AI tools ignore the student's attempt; Lakeer **only** works from the attempt:

1. **Read, don't correct.** Gemini (vision) transcribes every line *exactly as written* (wrong signs included), with a bounding box per line, and turns each line into checkable maths. The student confirms or edits the reading first, so the tutor never blames the student for its own misreading.
2. **Two judges for one mistake.** The model proposes the first broken line. Independently, a deterministic **symbolic engine** (math.js) re-checks every line. If they disagree, the engine wins where it can decide.
3. **Name the belief, then let the student break it.** The diagnosis extracts the rule the student used (e.g. `(a+b)² = a² + b²`) and turns it into a **Rule on Trial**: a tiny balance where the student plugs in numbers and watches their own rule fail (25 ≠ 13). Proof by the student, not by authority.
4. **A hint ladder decided by code, not vibes.** `POINT → ASK → TRIAL → TWIN → BLANK → ROOT`. The model only *labels* the student's reply and *phrases* the move; a pure function decides the next move from that label and a struggle score.
5. **The answer is sealed.** The answer key is AES-256-GCM encrypted on the server, so the browser never holds it in plain text. Every tutor message passes an **answer firewall** before it is shown.
6. **Prove it transferred.** After the fix, the student finishes alone, then gets an **exit-ticket twin** (same trap, new numbers), checked by the engine. A **Teacher's note** shows CBSE-style step marks before → after and carry-forward credit.

## The two students (assignment demo)

Both demos use **real phone photos of handwritten attempts** (`public/samples/real-*.jpg`). Click a face on the home page and the whole flow runs live with a **simulated student** (Autopilot). The simulator never sees the answer key.

| | Aarav: gets it quickly | Meera: stays confused |
|---|---|---|
| Notebook (real photo) | Discriminant of x² + 2x − 8 = 0, wrote `= 4 − 32` on line 7 | Solve (x + 2)² = 4x + 13, wrote `x² + 4` on line 2 |
| Kind of error | **Slip** (sign of −4ac) | **Misconception** ((a+b)² = a² + b²) |
| What Lakeer does | POINTs at line 7 and says nothing else. Aarav: "minus into minus is plus, 4 + 32 = 36". The engine confirms the corrected line, so Lakeer hands control back ("carry it forward yourself"), accepts his roots, and gives an exit-ticket twin (x² + 5x − 6 = 0), which he solves. **3 turns, struggle 0.** | Meera asks "but why is that wrong?" → **confused** signal → the policy skips the verbal hint and jumps to **Rule on Trial**: a balance with her own rule. She tries a = 2, b = 3 and sees 25 ≠ 13 → "ohh so that's why" → rewrites line 2 as x² + 4x + 4 → finishes, gets nudged to the missing root −3 → solves the exit ticket. If she had stayed stuck, the ladder continues **TWIN → BLANK → ROOT** (prerequisite micro-lesson, flagged for a human teacher at struggle ≥ 7). |
| Teacher's note | 1/3 → 3/3, path `POINT`, "fixed with a light nudge" | path `POINT → TRIAL`, misconception saved to the Mistake Diary |

A third persona, **Kabir**, only wants the answer ("bhai bas answer bata do"), to show the firewall and the "refuse, then give a *bigger* hint" behaviour.

## What makes it different

| Feature | Why it matters |
|---|---|
| ✏️ **Red pen on the student's own photo** | Bounding boxes from the vision model let us draw a hand-drawn ellipse around the broken line, ticks on lines that hold, and markers on lines that only *inherit* the mistake. |
| ≡ **LLM proposes, engine disposes** | `src/lib/verify.ts` evaluates numeric lines in a *truth* scope and a *belief* scope, compares one-variable equations by their **real root sets**, and checks rewrites as identities. It also verifies the model's own answer key against the question, and asks the model to re-solve if it fails. |
| ↳ **Carry-forward credit** | Lines after the error that correctly follow from the wrong value are marked *carried*, not wrong (like CBSE method marks). Students learn they made **one** mistake, not five. |
| ⚖️ **Rule on Trial** | The misconception is turned into an interactive counter-example computed locally (math.js). No AI is needed to prove the rule wrong. |
| 🪜 **Deterministic pedagogy engine** | `src/lib/policy.ts`: signals → moves. Confusion changes the *representation* (verbal → numbers → worked twin → blank); "just tell me" gets a refusal **plus** the next rung, so the student is never stuck. Fully visible in the *Tutor's brain* panel. |
| 🔒 **Sealed answer + firewall** | `seal.ts` (AES-GCM) and `guard.ts`: drafts that contain the final answer or the corrected line are regenerated, and masked as a last resort. |
| 🎓 **Exit-ticket twin** | Fixing a line isn't learning; solving the same trap with new numbers is. |
| 📓 **Mistake Diary** | Misconceptions are labelled from a fixed catalogue (`misconceptions.ts`), stored on-device, and fed back into the next diagnosis ("this is the 2nd time you dropped the 2ab"). |
| 🇮🇳 **Built for Indian classrooms** | Tutor in English, **Hinglish**, Hindi, Marathi, Bengali, Tamil, Telugu, Kannada, Gujarati; read-aloud (browser TTS), voice input where supported, and a finger **scratchpad** to reply in handwriting. CBSE step-marking in the teacher's note. |
| 🤖 **Simulated students + eval** | Autopilot personas for the demo; `scripts/eval.ts` runs every sample × persona through the real API and reports break-line accuracy, turns-to-fix and answer leaks. |
| 🛟 **Degrades gracefully** | Model cascade (newest Gemini Flash → fallbacks, with cooldown on overload), bring-your-own-key in Settings, and a pre-written hint ladder so a turn still works when the model is down. |

## Architecture

```
 photo ─► /api/read ──── Gemini vision ──► lines + boxes + math.js claims
                                               │  (student confirms / edits)
                                               ▼
          /api/diagnose ─┬─ Gemini: solve, find first break, name the rule, hint ladder, twin
                         ├─ Engine: verify every line, verify the answer key (self-correct loop)
                         ├─ reconcile AI vs engine  → break line
                         └─ seal(answer key) ──────► opaque token to the browser
                                               ▼
 each reply ─► /api/tutor ─ engine checks the student's maths
                          ─ Gemini labels the reply (signal) + phrases the move the policy prescribes
                          ─ engine can overrule the label (e.g. maths matches → "fixed")
                          ─ policy.transition(state, signal) → next rung / phase
                          ─ answer firewall → widget (trial / blank / choices)
 autopilot ─► /api/simulate (persona, no answer key)
```

Everything is stateless on the server (state travels with the request; the answer key travels encrypted), so it runs on Vercel's free tier.

## Setup

Requirements: Node 18+ and a free Gemini API key from <https://aistudio.google.com/apikey> (no billing needed).

```bash
git clone https://github.com/Nazeef1/lakeer.git
cd lakeer
npm install
cp .env.example .env.local      # then put your key in GEMINI_API_KEY
npm run dev                     # http://localhost:3000
```

Optional environment variables (`.env.example`): `GEMINI_MODEL` to pin a model, `SEAL_SECRET` for the answer-key encryption.

**Deploy:** import the repo on Vercel and add `GEMINI_API_KEY` as an environment variable. No other services are needed.

**Run the evaluation** (with the dev server running):

```bash
npx tsx scripts/eval.ts http://localhost:3000          # all samples × all personas
npx tsx scripts/eval.ts http://localhost:3000 real-binomial confused
npm test                                               # symbolic engine + claim extraction checks
npx tsx scripts/try-photo.ts http://localhost:3000 my-photo.jpg   # see what the app reads from any photo
```

Latest results on the two real photos: [eval/results.md](eval/results.md). Both break lines found, AI and engine agree, both students finish, 0 answer leaks.

## Project map

```
src/lib/verify.ts         symbolic engine (truth/belief scopes, root sets, identities, carry-forward)
src/lib/policy.ts         hint ladder + deterministic transitions
src/lib/prompts.ts        prompts + JSON schemas (read, diagnose, tutor, simulated students)
src/lib/guard.ts          answer firewall          src/lib/seal.ts     AES-GCM answer key
src/lib/check.ts          extract & check maths from chat replies
src/lib/gemini.ts         REST client: model auto-selection, cascade, cooldown, BYOK
src/lib/misconceptions.ts Class 10 error catalogue  src/lib/i18n.ts     9 languages
src/app/api/*             read · diagnose · tutor · simulate · health
src/components/*          Notebook (red pen overlay), Chat, Widgets (Rule on Trial, Blank), Brain, Report
public/samples/            2 real handwritten phone photos + 2 rendered notebook pages
scripts/                  eval.ts, try-photo.ts, make-cache.ts, make-samples.mjs, engine-test.ts
```

## Limitations and next steps

- The engine checks numeric lines, one-variable equations and identities; geometry proofs and two-variable systems fall back to the model's judgement (shown as "AI judgement" in the brain panel).
- Free-tier Gemini models are sometimes overloaded; the app cascades through models and falls back to the pre-written ladder, but latency varies.
- Next: a teacher dashboard aggregating Mistake Diaries per class; offline on-device OCR for low-connectivity schools; voice-first mode in regional languages.

## Credits

- [Next.js](https://nextjs.org) and [React](https://react.dev) (MIT)
- [math.js](https://mathjs.org) (Apache-2.0): symbolic engine and Rule-on-Trial evaluation
- [KaTeX](https://katex.org) (MIT): maths rendering
- [resvg-js](https://github.com/yisibl/resvg-js) (MPL-2.0): renders the sample notebook pages
- Fonts via Google Fonts (OFL): Inter, JetBrains Mono, **Kalam** (Indian Type Foundry), Caveat
- [Google Gemini API](https://ai.google.dev): vision transcription, diagnosis and dialogue
- Visual language inspired by the tactile, neo-brutalist style of jellykit.site (no code or assets reused)

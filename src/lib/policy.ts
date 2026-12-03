/**
 * The pedagogy engine. Deterministic on purpose: the language model only
 * *labels* the student's reply (a Signal) and *phrases* the response; the
 * decision about what to do next lives here, in plain code, so it is
 * predictable, testable and explainable.
 *
 * Hint ladder (each rung gives away a little more, never the answer):
 *   point -> ask -> trial -> twin -> blank -> root
 */
import type { BrainEvent, Rung, Signal, TutorState } from "./types";

export const RUNGS: Rung[] = ["point", "ask", "trial", "twin", "blank", "root"];

export const RUNG_INFO: Record<Rung, { label: string; short: string; move: string }> = {
  point: {
    label: "Point at the line", short: "POINT",
    move: "Point at the broken line by its number, the way a teacher taps a notebook. Do NOT say what is wrong. Ask the student to re-check ONE specific thing on that line.",
  },
  ask: {
    label: "Ask one sharp question", short: "ASK",
    move: "Ask exactly ONE Socratic question aimed at the precise operation that broke (e.g. 'What is (−4) × (−8)?'). No explanation yet.",
  },
  trial: {
    label: "Put their rule on trial", short: "TRIAL",
    move: "Say out loud the rule the student silently used (in their words), then invite them to test it with the small numbers in the tester below. Let the numbers prove it wrong. Do not state the correct rule yet.",
  },
  twin: {
    label: "Worked twin example", short: "TWIN",
    move: "Show a fully worked mini-example of the SAME move on DIFFERENT, simpler numbers (2–3 short lines). Then ask them to do the same thing on their own line.",
  },
  blank: {
    label: "Fill the one blank", short: "BLANK",
    move: "Rewrite the student's broken line with only the single critical piece replaced by ___ and ask them to fill it. Return it in widget.template.",
  },
  root: {
    label: "Go one concept back", short: "ROOT",
    move: "Step back to the prerequisite idea with a 2-line micro-lesson and one very easy check question. Be warm; tell them it's normal to need this. Never give the final answer.",
  },
};

export function initialState(): TutorState {
  return {
    turn: 0, rung: 0, struggle: 0, streak: 0, phase: "repair", asks: 0,
    firewallBlocks: 0, rungsUsed: ["point"], teacherFlag: false, twinTurns: 0, startedAt: Date.now(),
  };
}

export interface Plan {
  move: string;        // instruction for the model
  rung: Rung;
  state: TutorState;
  events: BrainEvent[];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Pure function: given the current state and what the student did, decide the next move. */
export function transition(prev: TutorState, signal: Signal): Plan {
  const s: TutorState = { ...prev, rungsUsed: [...prev.rungsUsed], turn: prev.turn + 1 };
  const ev: BrainEvent[] = [];
  const now = Date.now();
  const log = (kind: BrainEvent["kind"], text: string) => ev.push({ t: now, kind, text });
  const climb = (by = 1, why = "") => {
    const before = s.rung;
    s.rung = clamp(s.rung + by, 0, RUNGS.length - 1);
    if (s.rung !== before) log("move", `Climb ${RUNG_INFO[RUNGS[before]].short} → ${RUNG_INFO[RUNGS[s.rung]].short}${why ? ` (${why})` : ""}`);
  };
  let move = "";

  log("signal", `Student signal: ${signal.replace("_", " ")}`);

  if (s.phase === "repair") {
    switch (signal) {
      case "fixed":
      case "final_right":
        s.streak++; s.struggle = clamp(s.struggle - 1.5, 0, 10);
        s.phase = signal === "final_right" ? "twin" : "finish";
        move = signal === "final_right"
          ? "They reached the correct final answer. Celebrate specifically (name what they fixed). Then offer the exit-ticket twin question (same trap, new numbers) given in TWIN_QUESTION — ask it exactly."
          : "They fixed the broken line. Praise the exact fix in one line. Tell them which of their later lines they can keep the method of, and ask them to carry the corrected value forward to the final answer themselves.";
        log("move", s.rung <= 1 ? "Fast path: fixed early → hand control back" : "Repair done → student finishes alone");
        break;
      case "partial":
        s.streak = 0; s.struggle = clamp(s.struggle + 0.5, 0, 10);
        move = "They are close. Acknowledge the part that is right, then narrow the focus to the remaining piece. Stay on the same hint level.";
        log("move", "Partial → stay on this rung, narrow focus");
        break;
      case "confused":
        s.streak = 0; s.struggle = clamp(s.struggle + 1.5, 0, 10);
        climb(s.rung === 0 ? 2 : 1, "confusion → change representation");
        break;
      case "wrong":
      case "final_wrong":
        s.streak = 0; s.struggle = clamp(s.struggle + 1, 0, 10);
        climb(1, "new attempt still wrong");
        break;
      case "asks_answer":
        s.asks++; s.struggle = clamp(s.struggle + 0.5, 0, 10);
        climb(1, "asked for answer → give a bigger hint instead");
        move = "FIREWALL: the student asked for the answer. Kindly refuse in one short line (explain that finding it themselves is what makes it stick), then immediately give the next hint below so they don't feel stuck.";
        log("firewall", "Answer request refused; bigger hint offered instead");
        break;
      case "off_topic":
        move = "Gently bring them back to the line in one sentence, then restate the current hint.";
        log("move", "Off-topic → redirect");
        break;
    }
    if (s.struggle >= 7 && RUNGS[s.rung] !== "root") {
      s.rung = RUNGS.indexOf("root");
      s.teacherFlag = true;
      log("move", "Struggle ≥ 7 → jump to ROOT (prerequisite) and flag for a human teacher");
    }
    const r = RUNGS[s.rung];
    if (!s.rungsUsed.includes(r)) s.rungsUsed.push(r);
    if (!move) move = RUNG_INFO[r].move;
    else if (s.phase === "repair") move += "\nNext hint level to use: " + RUNG_INFO[r].label + " — " + RUNG_INFO[r].move;
  } else if (s.phase === "finish") {
    if (signal === "final_right") {
      s.phase = "twin"; s.streak++;
      move = "Correct final answer. Celebrate in one line, mention that they only needed to fix one line. Then ask the exit-ticket TWIN_QUESTION exactly as given (same trap, new numbers).";
      log("move", "Final answer verified → exit ticket");
    } else if (signal === "asks_answer") {
      s.asks++;
      move = "FIREWALL: refuse kindly, then give a small nudge for the remaining step only.";
      log("firewall", "Answer request refused during finish");
    } else if (signal === "confused" || signal === "wrong" || signal === "final_wrong") {
      s.struggle = clamp(s.struggle + 1, 0, 10);
      move = "The repair is done but the remaining steps went wrong. Point to where in the remaining work it slipped and give a small nudge. Do not solve it.";
      log("move", "Finishing slip → small nudge on remaining steps");
    } else {
      move = "Encourage them to finish the remaining steps to the final answer.";
    }
  } else if (s.phase === "twin") {
    const twinTurns = prev.twinTurns ?? 0;
    s.twinTurns = twinTurns + 1;
    if (signal === "final_right" || signal === "fixed") {
      s.phase = "done";
      move = "They solved the exit ticket: transfer confirmed. Celebrate warmly in 2 lines, name the trap they now know how to avoid. Tell them their teacher's note is ready. Do not ask any further question.";
      log("move", "Exit ticket correct → transfer confirmed, session done");
    } else if (signal === "asks_answer" || signal === "off_topic" || twinTurns >= 3) {
      s.phase = "done";
      move = "Wrap up kindly in 2 lines: say the trap from their notebook is fixed, the exit ticket can be finished later, and the teacher's note is ready. Do not reveal the exit-ticket answer and do not ask any further question.";
      log("move", "Exit ticket: wrap up (time box reached)");
    } else if (signal === "partial") {
      move = "They are making progress on the exit ticket and avoided the trap so far. Acknowledge it in a few words (vary your wording) and ask for the next step only.";
      log("move", "Exit ticket progressing → let them continue");
    } else {
      s.struggle = clamp(s.struggle + 1, 0, 10);
      s.streak = s.streak > 0 ? -1 : s.streak - 1;
      if (s.streak <= -2) {
        s.phase = "done"; s.teacherFlag = true;
        move = "They haven't got the exit ticket yet. Don't reveal it. Say it's fine, recap the trap in one line, and tell them their teacher's note will suggest practice. Do not ask any further question.";
        log("move", "Exit ticket missed twice → flag for practice");
      } else {
        move = "Exit ticket attempt is wrong. Remind them of the same trap they fixed earlier (refer to their original line number), without solving.";
        log("move", "Exit ticket wrong → reminder of the same trap");
      }
    }
  } else {
    move = "Session is complete. Answer briefly and kindly.";
  }

  if (s.phase === "done" && !s.endedAt) s.endedAt = now;
  return { move, rung: RUNGS[s.rung], state: s, events: ev };
}

/** What the model is told: for each possible signal, what the engine will do. */
export function planTable(state: TutorState): Record<Signal, string> {
  const signals: Signal[] = ["fixed", "partial", "wrong", "confused", "asks_answer", "final_right", "final_wrong", "off_topic"];
  const out = {} as Record<Signal, string>;
  for (const sig of signals) out[sig] = transition(state, sig).move;
  return out;
}

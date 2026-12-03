// Shared types used by the browser and the API routes.

/** Normalised box from Gemini: [ymin, xmin, ymax, xmax] on a 0..1000 grid. */
export type Box = [number, number, number, number];

export interface ReadStep {
  id: number;            // 1-based line number as it appears in the notebook
  text: string;          // what the student wrote, in plain text (e.g. "D = 4 - 32")
  latex: string;         // same line as LaTeX for pretty rendering
  math: string[];        // machine-checkable claims in math.js syntax ([] if prose)
  box: Box | null;       // where the line sits on the photo
  legibility: number;    // 0..1 how sure the reader is about this line
}

export interface Reading {
  question: string;
  questionLatex: string;
  topic: string;
  chapter: string;       // NCERT Class 10 chapter name
  steps: ReadStep[];
  studentFinal: string;  // the answer the student ended with (or "")
  bindings: Record<string, string>; // known quantities from the question (math.js)
  questionClaims: string[];         // the question's own equation(s) in math.js
  language: string;      // language the student wrote in (if any words)
  notes: string;         // anything odd about the photo
}

export type StepVerdict = "ok" | "break" | "carried" | "unchecked";

export interface VerifiedStep {
  id: number;
  verdict: StepVerdict;
  detail: string;        // human readable reason from the engine
}

export interface EngineReport {
  steps: VerifiedStep[];
  firstBreak: number | null;   // engine's opinion
  checkedCount: number;
  answerKeyOk: boolean | null; // did the AI's answer key satisfy the question?
}

export type ErrorKind = "slip" | "misconception" | "gap" | "misread";

export interface Diagnosis {
  breakStep: number;               // final decision (AI + engine reconciled)
  aiBreakStep: number;             // what the model alone said
  kind: ErrorKind;
  misconceptionId: string;         // key in MISCONCEPTIONS
  summary: string;                 // one line, for the teacher (never shown to student before fix)
  studentRule: string;             // the implicit rule the student used, e.g. "(a+b)^2 = a^2 + b^2"
  trial: RuleTrial | null;         // numbers that put the rule on trial
  whatWentRight: string;           // genuine praise for correct parts
  marks: { total: number; before: number; rationale: string };
  ladder: string[];                // pre-written rung texts (fallback when the model is busy)
  prerequisite: string;            // concept one level down
  twin: { question: string } | null; // exit-ticket problem, same trap (its answer is sealed)
  consensus: "agree" | "engine-overrode" | "ai-only";
}

export interface RuleTrial {
  rule: string;        // "(a+b)^2 = a^2+b^2"
  lhs: string;         // math.js: "(a+b)^2"
  rhs: string;         // math.js: "a^2+b^2"
  vars: string[];      // ["a","b"]
  suggested: Record<string, number>; // {a:2,b:3}
}

/** The secret part of the session. Encrypted before it reaches the browser. */
export interface AnswerKey {
  finalClaims: string[];   // e.g. ["x = 2", "x = -4"]
  finalText: string;       // "x = 2 or x = -4"
  correctSteps: string[];  // reference solution (never sent to the student in plain text)
  correctBreakLine: string; // what the broken line should have been
  breakClaims: string[];   // math.js claims for the corrected broken line
  twinClaims: string[];    // answer of the exit-ticket question
}

export type Rung = "point" | "ask" | "trial" | "twin" | "blank" | "root";

export type Signal =
  | "fixed"        // student repaired the broken step
  | "partial"      // on the right track
  | "wrong"        // new attempt, still wrong
  | "confused"     // "I don't get it", "?", "idk"
  | "asks_answer"  // "just tell me the answer"
  | "final_right"  // reached a correct final answer
  | "final_wrong"  // gave a final answer that's wrong
  | "off_topic";

export interface BrainEvent {
  t: number;
  kind: "signal" | "move" | "engine" | "firewall" | "memory" | "info";
  text: string;
}

export interface TutorState {
  turn: number;
  rung: number;              // index into RUNGS
  struggle: number;          // 0..10
  streak: number;            // consecutive good signals
  phase: "repair" | "finish" | "twin" | "done";
  asks: number;              // times student asked for the answer
  firewallBlocks: number;
  rungsUsed: Rung[];
  teacherFlag: boolean;
  twinTurns: number;         // attempts at the exit ticket
  startedAt: number;
  endedAt?: number;
}

export interface Widget {
  type: "trial" | "blank" | "choices";
  trial?: RuleTrial;
  template?: string;     // "D = b^2 ___ 4ac" (blank shown as ___)
  choices?: string[];
}

export interface ChatMsg {
  role: "tutor" | "student";
  text: string;
  image?: string;        // data URL of a scratchpad drawing
  rung?: Rung;
  widget?: Widget | null;
  signal?: Signal;
  engineNote?: string;
  sim?: string;          // name of the simulated student who wrote it (autopilot)
}

export interface TutorTurnResult {
  message: string;
  signal: Signal;
  rung: Rung;
  widget: Widget | null;
  state: TutorState;
  events: BrainEvent[];
  engineNote?: string;
  source: "model" | "fallback";
}

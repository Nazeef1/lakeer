/**
 * A small catalogue of Class 10 (CBSE/NCERT) error patterns.
 * The model must label each mistake with one of these ids, which lets the app
 * remember patterns across sessions (Mistake Diary) and talk to teachers in
 * consistent words instead of free-form text.
 */
export interface Misconception {
  id: string;
  name: string;
  chapter: string;
  kind: "slip" | "misconception" | "gap";
  note: string; // for the teacher's report
}

export const MISCONCEPTIONS: Misconception[] = [
  { id: "sign-transpose", name: "Moved a term across '=' without changing its sign", chapter: "Linear / Quadratic Equations", kind: "misconception", note: "Treats '=' like a wall instead of 'doing the same to both sides'. Practise balance-model problems." },
  { id: "neg-times-neg", name: "Sign error multiplying negatives", chapter: "Any", kind: "slip", note: "Knows the rule, drops it under load. Encourage writing brackets around negative numbers." },
  { id: "discriminant-sign", name: "Lost the minus inside −4ac when c is negative", chapter: "Quadratic Equations", kind: "slip", note: "Substitute with brackets: −4(1)(−8). Very common in board exams." },
  { id: "binomial-square", name: "Believes (a+b)² = a² + b²", chapter: "Polynomials / Quadratics", kind: "misconception", note: "Missing the 2ab term. Area-model (square split into 4 parts) usually fixes it for good." },
  { id: "distribute-minus", name: "Minus sign not distributed over a bracket", chapter: "Polynomials", kind: "slip", note: "−(a − b) written as −a − b. Ask the student to rewrite as −1 × (a − b)." },
  { id: "grouping-sign", name: "Wrong sign when taking a common factor while splitting the middle term", chapter: "Quadratic Equations", kind: "slip", note: "Check each group by expanding back." },
  { id: "ap-nth-term", name: "Used a + nd instead of a + (n−1)d", chapter: "Arithmetic Progressions", kind: "misconception", note: "Fence-post error: the first term needs zero jumps. Count jumps on a number line." },
  { id: "ap-sum", name: "Mis-remembered the AP sum formula", chapter: "Arithmetic Progressions", kind: "gap", note: "Derive Sₙ by writing the series forwards and backwards." },
  { id: "pythagorean-linear", name: "Used sin A + cos A = 1 instead of sin²A + cos²A = 1", chapter: "Trigonometry", kind: "misconception", note: "Drops the squares. Test with A = 45° or a 3-4-5 triangle." },
  { id: "trig-ratio-swap", name: "Mixed up the trigonometric ratios", chapter: "Trigonometry", kind: "gap", note: "Re-anchor with a labelled right triangle." },
  { id: "cancel-across-plus", name: "Cancelled terms across a + sign", chapter: "Polynomials / Rational expressions", kind: "misconception", note: "(a+b)/a ≠ b. Only common factors cancel." },
  { id: "sqrt-of-sum", name: "Believes √(a+b) = √a + √b", chapter: "Real Numbers / Quadratics", kind: "misconception", note: "Try √(9+16)." },
  { id: "lost-root", name: "Lost a solution (divided by x, or took only the + square root)", chapter: "Quadratic Equations", kind: "misconception", note: "Remind: x² = 9 has two answers; never divide by an expression that can be 0." },
  { id: "fraction-add", name: "Added fractions as (a+c)/(b+d)", chapter: "Any", kind: "misconception", note: "Use a common denominator; check with 1/2 + 1/2." },
  { id: "formula-recall", name: "Used the wrong formula", chapter: "Mensuration / Coordinate Geometry", kind: "gap", note: "Revise formula derivation, not just memory." },
  { id: "arithmetic-slip", name: "Plain calculation slip", chapter: "Any", kind: "slip", note: "Understands the method. Encourage a quick reverse-check." },
  { id: "copy-error", name: "Copied a number wrongly from the question or a previous line", chapter: "Any", kind: "slip", note: "Underline given values before starting." },
  { id: "other", name: "Other reasoning error", chapter: "Any", kind: "misconception", note: "See the tutor transcript." },
];

export const MISCONCEPTION_IDS = MISCONCEPTIONS.map((m) => m.id);
export const byId = (id: string) => MISCONCEPTIONS.find((m) => m.id === id) ?? MISCONCEPTIONS[MISCONCEPTIONS.length - 1];

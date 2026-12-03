import { verifyReading, compareClaims } from "../src/lib/verify";
import type { Reading } from "../src/lib/types";
const mk = (bindings: Record<string,string>, questionClaims: string[], steps: string[][]): Reading => ({
  question: "", questionLatex: "", topic: "", chapter: "", studentFinal: "", language: "en", notes: "",
  bindings, questionClaims,
  steps: steps.map((m, i) => ({ id: i + 1, text: m.join(", "), latex: "", math: m, box: null, legibility: 1 })),
});
const cases: [string, Reading, string[]][] = [
  ["discriminant", mk({ a: "1", b: "2", c: "-8" }, ["x^2 + 2*x - 8 = 0"], [
    ["x^2 + 2x - 8 = 0"], ["a = 1", "b = 2", "c = -8"], ["D = b^2 - 4*a*c = (2)^2 - 4*(1)*(-8)"], ["D = 4 - 32"], ["D = -28"], [] ]), ["x = 2", "x = -4"]],
  ["binomial", mk({}, ["(x+2)^2 = 4x + 13"], [
    ["(x+2)^2 = 4x + 13"], ["x^2 + 4 = 4x + 13"], ["x^2 - 4x - 9 = 0"], ["x = (4 + sqrt(52))/2", "x = (4 - sqrt(52))/2"] ]), ["x = 3", "x = -3"]],
  ["ap", mk({ a: "7", d: "4", n: "20", a_20: "a + (n-1)*d" }, [], [
    ["a = 7", "d = 4"], ["a_20 = a + n*d"], ["a_20 = 7 + 20*4"], ["a_20 = 87"] ]), ["a_20 = 83"]],
  ["trig", mk({ A: "asin(3/5)" }, ["sin(A) = 3/5"], [
    ["sin(A)^2 + cos(A)^2 = 1"], ["cos(A) = 1 - sin(A)"], ["cos(A) = 1 - 3/5"], ["cos(A) = 2/5"] ]), ["cos(A) = 4/5"]],
];
for (const [name, r, key] of cases) {
  const rep = verifyReading(r, key);
  console.log(name, "firstBreak=", rep.firstBreak, "keyOk=", rep.answerKeyOk, rep.steps.map(s => `${s.id}:${s.verdict}`).join(" "));
}
console.log(compareClaims(["x = -4", "x = 2"], ["x = 2", "x = -4"], {}), compareClaims(["x = 2"], ["x = 2", "x = -4"], {}),
  compareClaims(["D = 36"], ["D = 36"], {}), compareClaims(["a_20 = 83"], ["a_20 = 83"], {a:"7"}), compareClaims(["cos(A) = 4/5"], ["cos(A) = 4/5"], {A:"asin(3/5)"}), compareClaims(["D = 4 + 32"], ["D = 4 + 32"], {}));

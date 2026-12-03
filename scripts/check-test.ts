/* eslint-disable @typescript-eslint/no-explicit-any */
import { extractClaims, engineCheck } from "../src/lib/check";
const key = { finalClaims: ["x = 3", "x = -3"], finalText: "", correctSteps: [], correctBreakLine: "x^2 + 4x + 4 = 4x + 13", breakClaims: ["x^2 + 4*x + 4 = 4*x + 13"], twinClaims: [] };
const reading: any = { bindings: {}, question: "", steps: [] };
for (const t of ["Is it just x = 3?", "Oh, is it x = -3 also?", "x = 3 and x = -3", "x = ±3", "So I should write it as x^2 + 4x + 4?", "so x^2 + 4x + 4 = 4x + 13", "x^2 - 9 = 0", "oh wait, -4 x 1 x -8 is +32. so D = 4 + 32 = 36"]) {
  const c = extractClaims(t, key as any);
  const e = engineCheck(c, key as any, reading);
  console.log(JSON.stringify(t).padEnd(55), JSON.stringify(c), e.vsFinal, e.vsBreak);
}
const k2 = { finalClaims: ["cos(A) = 4/5"], finalText: "", correctSteps: [], correctBreakLine: "cos^2 A = 1 - sin^2 A", breakClaims: ["cos(A)^2 = 1 - sin(A)^2"], twinClaims: [] };
for (const t of ["cos A = 4/5", "is it 4/5?", "cos^2 A = 1 - 9/25"]) {
  const c = extractClaims(t, k2 as any); const e = engineCheck(c, k2 as any, { bindings: { A: "asin(3/5)" } } as any);
  console.log(JSON.stringify(t).padEnd(55), JSON.stringify(c), e.vsFinal, e.vsBreak);
}

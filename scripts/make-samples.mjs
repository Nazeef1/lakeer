// Renders the demo notebook pages (public/samples/*.png).
// Usage: node scripts/make-samples.mjs <path-to-fonts-dir>
// Fonts: Kalam (Indian Type Foundry, OFL) and Caveat (OFL) from github.com/google/fonts
import { Resvg } from "@resvg/resvg-js";
import fs from "node:fs";
import path from "node:path";

const fontDir = process.argv[2];
if (!fontDir) throw new Error("pass the fonts directory");
const W = 1200, LINE = 74, TOP = 250, LEFT = 150;

// tiny seeded RNG so pages are stable between runs
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** "x^2 + 4" -> svg tspans with raised exponents */
function mark(text) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return text.split(/(\^\{[^}]+\}|\^.|_\{[^}]+\}|_.)/).map((part) => {
    if (part.startsWith("^")) return `<tspan dy="-16" font-size="0.62em">${esc(part.replace(/^\^\{?|\}$/g, ""))}</tspan><tspan dy="16"> </tspan>`;
    if (part.startsWith("_")) return `<tspan dy="10" font-size="0.6em">${esc(part.replace(/^_\{?|\}$/g, ""))}</tspan><tspan dy="-10"> </tspan>`;
    return esc(part);
  }).join("");
}

function page({ file, seed, owner, date, q, lines, ink = "#1d3a8f", tilt = -1.2 }) {
  const H = Math.max(1000, TOP + LINE * (lines.length + 4) + 40);
  const r = rng(seed);
  let rules = "";
  for (let y = TOP - LINE; y < H - 40; y += LINE) rules += `<line x1="0" y1="${y + 18}" x2="${W}" y2="${y + 18}" stroke="#9fc3e6" stroke-width="2" opacity="0.75"/>`;
  const body = lines.map((ln, i) => {
    const y = TOP + LINE * (i + 2) + (r() - 0.5) * 6;
    const x = LEFT + (ln.indent || 0) + (r() - 0.5) * 10;
    const rot = (r() - 0.5) * 1.6;
    return `<text x="${x}" y="${y}" transform="rotate(${rot.toFixed(2)} ${x} ${y})" font-family="Kalam" font-size="50" fill="${ink}">${mark(ln.t)}</text>`;
  }).join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="light" cx="35%" cy="25%" r="90%">
      <stop offset="0" stop-color="#fffdf6"/><stop offset="0.7" stop-color="#f3eee1"/><stop offset="1" stop-color="#d9d1bd"/>
    </radialGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 0.45 0 0 0 0 0.42 0 0 0 0 0.35 0 0 0 0.10 0"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#2c2a26"/>
  <g transform="rotate(${tilt} ${W / 2} ${H / 2}) translate(20 18)">
    <rect x="10" y="10" width="${W - 60}" height="${H - 50}" fill="url(#light)"/>
    <rect x="10" y="10" width="${W - 60}" height="${H - 50}" filter="url(#grain)"/>
    ${rules}
    <line x1="${LEFT - 30}" y1="10" x2="${LEFT - 30}" y2="${H - 40}" stroke="#e0736b" stroke-width="3"/>
    <text x="${W - 470}" y="${TOP - 120}" font-family="Caveat" font-size="44" fill="${ink}">${owner}</text>
    <text x="${W - 470}" y="${TOP - 70}" font-family="Caveat" font-size="38" fill="${ink}">Date: ${date}</text>
    <text x="${LEFT}" y="${TOP + 6}" font-family="Kalam" font-size="46" fill="#222">${mark(q[0])}</text>
    ${q[1] ? `<text x="${LEFT + 50}" y="${TOP + LINE + 2}" font-family="Kalam" font-size="46" fill="#222">${mark(q[1])}</text>` : ""}
    ${body}
  </g>
</svg>`;
  const png = new Resvg(svg, {
    font: { fontFiles: [path.join(fontDir, "Kalam-Regular.ttf"), path.join(fontDir, "Caveat.ttf")], loadSystemFonts: true, defaultFontFamily: "Kalam" },
    fitTo: { mode: "width", value: 880 },
  }).render().asPng();
  fs.writeFileSync(path.join("public/samples", file), png);
  console.log("wrote", file, png.length);
}

page({
  file: "discriminant.png", seed: 11, owner: "Aarav  -  X B", date: "02/12",
  q: ["Q4. Find the nature of roots of", "x^2 + 2x - 8 = 0 and solve if real."],
  lines: [
    { t: "x^2 + 2x - 8 = 0" },
    { t: "a = 1,  b = 2,  c = -8" },
    { t: "D = b^2 - 4ac = (2)^2 - 4(1)(-8)" },
    { t: "= 4 - 32", indent: 46 },
    { t: "= -28", indent: 46 },
    { t: "Since D < 0, no real roots." },
  ],
});

page({
  file: "binomial.png", seed: 29, owner: "Meera  -  X A", date: "02/12", tilt: 0.9,
  q: ["Q7. Solve for x :", "(x + 2)^2 = 4x + 13"],
  lines: [
    { t: "(x + 2)^2 = 4x + 13" },
    { t: "x^2 + 4 = 4x + 13" },
    { t: "x^2 - 4x - 9 = 0" },
    { t: "x = [4 ± √(16 + 36)] / 2" },
    { t: "x = (4 ± √52) / 2" },
  ],
});

page({
  file: "ap.png", seed: 47, owner: "Kabir  -  X C", date: "03/12", tilt: -0.6, ink: "#20306e",
  q: ["Q2. Find the 20th term of the AP:", "7, 11, 15, ..."],
  lines: [
    { t: "a = 7,  d = 11 - 7 = 4" },
    { t: "a_{20} = a + nd" },
    { t: "= 7 + 20 × 4", indent: 64 },
    { t: "= 7 + 80 = 87", indent: 64 },
    { t: "20th term = 87" },
  ],
});

page({
  file: "trig.png", seed: 83, owner: "Zoya  -  X B", date: "03/12", tilt: 1.4, ink: "#14316b",
  q: ["Q5. If sin A = 3/5, find cos A."],
  lines: [
    { t: "sin^2 A + cos^2 A = 1" },
    { t: "cos A = 1 - sin A" },
    { t: "cos A = 1 - 3/5" },
    { t: "cos A = 2/5" },
  ],
});

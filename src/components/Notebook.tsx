"use client";
/**
 * The student's own photo with marks drawn on top, like a teacher's red pen:
 * a hand-drawn ellipse around the first broken line, ticks on correct lines,
 * a wavy underline on lines that only inherit the mistake.
 */
import { useEffect, useRef, useState } from "react";
import type { ReadStep, StepVerdict } from "@/lib/types";

interface Props {
  src: string;
  steps: ReadStep[];
  verdicts?: Record<number, StepVerdict>;
  breakStep?: number | null;
  scanning?: boolean;
  showNumbers?: boolean;
  focus?: number | null;
}

// deterministic wobble so the ellipse looks hand drawn but doesn't jump on re-render
function roughEllipse(cx: number, cy: number, rx: number, ry: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5);
  const pts: string[] = [];
  const start = -0.35, turns = Math.PI * 2 + 0.55;
  for (let i = 0; i <= 44; i++) {
    const t = start + (turns * i) / 44;
    const k = 1 + rnd() * 0.06 + (i / 44) * 0.05;
    pts.push(`${(cx + Math.cos(t) * rx * k).toFixed(1)},${(cy + Math.sin(t) * ry * k + rnd() * 1.5).toFixed(1)}`);
  }
  return "M" + pts.join(" L");
}

export default function Notebook({ src, steps, verdicts = {}, breakStep, scanning, showNumbers = true, focus }: Props) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const i = imgRef.current;
    if (i && i.complete && i.naturalWidth) setSize({ w: i.naturalWidth, h: i.naturalHeight });
  }, [src]);

  const W = size?.w ?? 1000, H = size?.h ?? 1000;
  const box = (b: number[]) => ({ y0: (b[0] / 1000) * H, x0: (b[1] / 1000) * W, y1: (b[2] / 1000) * H, x1: (b[3] / 1000) * W });

  return (
    <div className="photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imgRef} src={src} alt="Student's notebook page" onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
      {scanning && <div className="scan" />}
      {size && (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          {steps.map((s) => {
            if (!s.box) return null;
            const b = box(s.box);
            const v = verdicts[s.id];
            const isBreak = breakStep === s.id;
            const sw = Math.max(3, W / 260);
            return (
              <g key={s.id}>
                {focus === s.id && <rect x={b.x0 - 8} y={b.y0 - 6} width={b.x1 - b.x0 + 16} height={b.y1 - b.y0 + 12} fill="#ffd84d" opacity={0.35} rx={6} />}
                {showNumbers && (
                  <g transform={`translate(${Math.max(4, b.x0 - W * 0.045)} ${(b.y0 + b.y1) / 2})`}>
                    <rect x={-2} y={-H * 0.014} width={W * 0.034} height={H * 0.028} rx={4} fill={isBreak ? "#ff6b5e" : "#2b2a27"} />
                    <text x={W * 0.015} y={H * 0.008} textAnchor="middle" fontSize={H * 0.02} fontWeight={800} fill={isBreak ? "#111" : "#fff"} fontFamily="monospace">{s.id}</text>
                  </g>
                )}
                {v === "ok" && !isBreak && (
                  <path d={`M${b.x1 + W * 0.015} ${(b.y0 + b.y1) / 2} l${W * 0.012} ${H * 0.012} l${W * 0.025} -${H * 0.03}`} stroke="#12804a" strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                )}
                {v === "carried" && !isBreak && (
                  <g transform={`translate(${b.x1 + W * 0.018} ${(b.y0 + b.y1) / 2})`}>
                    <circle r={H * 0.016} fill="#ffd84d" stroke="#2b2a27" strokeWidth={2} />
                    <text y={H * 0.007} textAnchor="middle" fontSize={H * 0.02} fontWeight={900} fill="#2b2a27">↳</text>
                  </g>
                )}
                {isBreak && (
                  <>
                    <path
                      className="pen-draw"
                      d={roughEllipse((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.x1 - b.x0) / 2 + W * 0.03, (b.y1 - b.y0) / 2 + H * 0.018, s.id * 7 + 3)}
                      stroke="#e5383b" strokeWidth={sw * 1.4} fill="none" strokeLinecap="round" strokeLinejoin="round"
                    />
                    <text x={Math.min(W * 0.8, b.x1 + W * 0.05)} y={(b.y0 + b.y1) / 2 + H * 0.012} fontSize={H * 0.034} fill="#e5383b" fontFamily="var(--font-kalam), cursive" fontWeight={700} transform={`rotate(-4 ${b.x1} ${(b.y0 + b.y1) / 2})`}>
                      ← check this?
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

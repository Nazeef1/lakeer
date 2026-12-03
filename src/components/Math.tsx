"use client";
import katex from "katex";
import { useMemo } from "react";

function tex(src: string, display = false): string {
  try {
    return katex.renderToString(src, { throwOnError: false, displayMode: display, strict: "ignore" });
  } catch {
    return src.replace(/</g, "&lt;");
  }
}

/** Text with inline $...$ maths. */
export function RichText({ text }: { text: string }) {
  const html = useMemo(() => {
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br/>");
    return text.split(/(\$[^$]+\$)/g).map((p) => (p.startsWith("$") && p.endsWith("$") && p.length > 2 ? tex(p.slice(1, -1)) : esc(p))).join("");
  }, [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A whole line of maths. */
export function TeX({ src }: { src: string }) {
  const html = useMemo(() => tex(src), [src]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Plain text that may contain x^2, a_20, sqrt(…): rendered with real superscripts/subscripts. */
export function PlainMath({ text }: { text: string }) {
  const html = useMemo(() => {
    const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    return esc
      .replace(/\^\{([^}]+)\}|\^(-?[\w.]+)/g, (_, a, b) => `<sup>${a ?? b}</sup>`)
      .replace(/_\{([^}]+)\}|_(\w+)/g, (_, a, b) => `<sub>${a ?? b}</sub>`)
      .replace(/sqrt\(([^)]+)\)/g, "√($1)")
      .replace(/\*/g, "×");
  }, [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

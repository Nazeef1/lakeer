import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Kalam } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", weight: ["400", "500", "600", "700", "800", "900"] });
const jb = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jb", weight: ["400", "700"] });
const kalam = Kalam({ subsets: ["latin", "devanagari"], variable: "--font-kalam", weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Lakeer: find the line where your thinking broke",
  description: "An AI maths tutor for Class 10 that reads your handwritten attempt, circles the exact line that went wrong, and coaches you to fix it yourself.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#eee9df" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jb.variable} ${kalam.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}

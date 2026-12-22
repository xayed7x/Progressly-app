import { Manrope, Hind_Siliguri } from "next/font/google";

// Latin UI face: geometric, very readable, tabular figures for timers and counts.
// No `weight` list = the variable font: ONE file covers 400-800 instead of five.
export const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

// Bangla face. The browser falls back to it per glyph, so Bangla text in any
// element renders in Hind Siliguri without extra classes (see font stack in tailwind.config.ts).
// Only the Bengali glyphs (Manrope covers Latin), only the weights used (body, semibold, bold),
// and not preloaded: it downloads when Bangla text actually appears.
export const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali"],
  display: "swap",
  variable: "--font-bangla",
  weight: ["400", "600", "700"],
  preload: false,
});

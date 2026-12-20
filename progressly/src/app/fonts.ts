import { Manrope, Hind_Siliguri } from "next/font/google";

// Latin UI face: geometric, very readable, tabular figures for timers and counts.
export const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
  weight: ["400", "500", "600", "700", "800"],
});

// Bangla face. The browser falls back to it per glyph, so Bangla text in any
// element renders in Hind Siliguri without extra classes (see font stack in tailwind.config.ts).
export const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  display: "swap",
  variable: "--font-bangla",
  weight: ["400", "500", "600", "700"],
});

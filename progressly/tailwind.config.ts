import type { Config } from "tailwindcss";

const config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // ===== DESIGN TOKENS: "a calm study desk at night" =====
      // One source of truth: the RGB channels live in globals.css (:root = light, .dark = dark).
      colors: {
        canvas: "rgb(var(--canvas) / <alpha-value>)", // page background
        surface: "rgb(var(--surface) / <alpha-value>)", // cards
        raised: "rgb(var(--raised) / <alpha-value>)", // sheets, inputs, selected
        line: "var(--line)", // hairline
        ink: "rgb(var(--ink) / <alpha-value>)", // text
        "ink-muted": "rgb(var(--ink-muted) / <alpha-value>)", // secondary text
        overlay: "rgb(var(--overlay) / <alpha-value>)", // sheets, dialogs, popovers
        wash: "rgb(var(--wash) / <alpha-value>)", // subtle tint: white on dark, ink on light
        info: "rgb(var(--info) / <alpha-value>)", // links, invite
        streak: "rgb(var(--streak) / <alpha-value>)", // the flame only
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)", // primary green: fills, ring, completed days
          strong: "rgb(var(--accent-strong) / <alpha-value>)", // primary button background
          text: "rgb(var(--accent-text) / <alpha-value>)", // green as text / small icons
          foreground: "rgb(var(--accent-fg) / <alpha-value>)",
        },
        success: "rgb(var(--success) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",

        // shadcn-style names used by older components, mapped onto the tokens.
        background: "rgb(var(--canvas) / <alpha-value>)",
        foreground: "rgb(var(--ink) / <alpha-value>)",
        card: { DEFAULT: "rgb(var(--surface) / <alpha-value>)", foreground: "rgb(var(--ink) / <alpha-value>)" },
        popover: { DEFAULT: "rgb(var(--overlay) / <alpha-value>)", foreground: "rgb(var(--ink) / <alpha-value>)" },
        muted: { DEFAULT: "rgb(var(--raised) / <alpha-value>)", foreground: "rgb(var(--ink-muted) / <alpha-value>)" },
        border: "var(--line)",
        input: "rgb(var(--raised) / <alpha-value>)",
        ring: "rgb(var(--accent) / <alpha-value>)",
        destructive: { DEFAULT: "rgb(var(--warning) / <alpha-value>)", foreground: "rgb(var(--canvas) / <alpha-value>)" },
        primary: { DEFAULT: "rgb(var(--accent-strong) / <alpha-value>)", foreground: "rgb(var(--accent-fg) / <alpha-value>)" },
        secondary: { DEFAULT: "rgb(var(--raised) / <alpha-value>)", foreground: "rgb(var(--ink) / <alpha-value>)" },

        // Legacy names (kept so untouched components still render on-palette).
        accent1: "rgb(var(--accent) / <alpha-value>)",
        accent2: "rgb(var(--success) / <alpha-value>)",
        error: "rgb(var(--warning) / <alpha-value>)",
        textDark: "rgb(var(--canvas) / <alpha-value>)",
        textLight: "rgb(var(--ink-muted) / <alpha-value>)",
      },
      fontSize: {
        caption: ["12px", { lineHeight: "1.4", fontWeight: "400" }],
        "body-sm": ["14px", { lineHeight: "1.5", fontWeight: "400" }],
        body: ["16px", { lineHeight: "1.5", fontWeight: "400" }],
        "body-lg": ["18px", { lineHeight: "1.5", fontWeight: "400" }],
        h3: ["20px", { lineHeight: "1.4", fontWeight: "600" }],
        h2: ["24px", { lineHeight: "1.3", fontWeight: "700" }],
        h1: ["32px", { lineHeight: "1.2", fontWeight: "700" }],
        display: ["40px", { lineHeight: "1.1", fontWeight: "800" }],
        hero: ["56px", { lineHeight: "1.05", fontWeight: "800" }],
      },
      spacing: {
        xs: "4px",
        sm: "8px",
        md: "16px",
        lg: "24px",
        xl: "32px",
        "2xl": "48px",
        "3xl": "64px",
      },
      // Soft layered depth instead of hard borders; no glows.
      boxShadow: {
        xs: "0 1px 2px rgba(0,0,0,0.25)",
        sm: "0 2px 6px rgba(0,0,0,0.28)",
        md: "0 6px 18px rgba(0,0,0,0.32)",
        lg: "0 12px 32px rgba(0,0,0,0.38)",
        xl: "0 20px 48px rgba(0,0,0,0.45)",
        sheet: "0 -12px 40px rgba(0,0,0,0.5)",
      },
      borderRadius: {
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        "2xl": "24px",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "var(--font-bangla)", "system-ui", "sans-serif"],
        serif: ["var(--font-sans)", "var(--font-bangla)", "system-ui", "sans-serif"],
        bangla: ["var(--font-bangla)", "var(--font-sans)", "sans-serif"],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        pulse: {
          "50%": { opacity: ".5" },
        },
        fadeInUp: {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
        sheetUp: {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        sheetDown: {
          from: { transform: "translateY(0)" },
          to: { transform: "translateY(100%)" },
        },
        ringFill: {
          from: { strokeDashoffset: "100" },
          to: { strokeDashoffset: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        pulse: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-in-up": "fadeInUp 0.4s ease-out",
        shimmer: "shimmer 1.6s ease-in-out infinite",
        "sheet-up": "sheetUp 0.32s cubic-bezier(0.22, 1, 0.36, 1)",
        "sheet-down": "sheetDown 0.22s ease-in",
        "ring-fill": "ringFill 1s ease-out forwards",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("tailwind-scrollbar")],
} satisfies Config;

export default config;

import type { Config } from "tailwindcss";

/**
 * ClaimsRAG "ops terminal" palette — dark-only, deliberately single-look.
 * Semantic status colors map to the real `status` field in denials.csv:
 *   Paid -> paid (emerald), Denied -> denied (rose),
 *   Pending -> pending (amber), Appealed -> appealed (violet).
 * Engine colors distinguish the two retrieval routes:
 *   vector (cyan) vs graph (violet). Brand accent is teal.
 */
const config: Config = {
  darkMode: "class",
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          900: "#05080b",
          800: "#080d12",
          700: "#0b1218",
          600: "#0f1922",
          500: "#16232e",
        },
        brand: { DEFAULT: "#14b8a6", light: "#2dd4bf", dark: "#0d9488" },
        vector: { DEFAULT: "#22d3ee", dark: "#0891b2" },
        graph: { DEFAULT: "#a78bfa", dark: "#7c3aed" },
        paid: "#34d399",
        denied: "#fb7185",
        pending: "#fbbf24",
        appealed: "#a78bfa",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        "grid-pan": {
          "0%": { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "60px 60px" },
        },
        "scan": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-ring": {
          "0%": { transform: "scale(0.6)", opacity: "0.7" },
          "100%": { transform: "scale(2.2)", opacity: "0" },
        },
        blink: { "0%,49%": { opacity: "1" }, "50%,100%": { opacity: "0" } },
        ticker: { "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } },
      },
      animation: {
        "grid-pan": "grid-pan 8s linear infinite",
        scan: "scan 5s linear infinite",
        "fade-up": "fade-up 0.6s ease-out both",
        "pulse-ring": "pulse-ring 2.4s ease-out infinite",
        blink: "blink 1.1s step-end infinite",
        ticker: "ticker 40s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;

import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { 950: "#0b1430", 900: "#0f1b3d", 800: "#16244f", 700: "#1e3064", 600: "#2b3f7a" },
        brand: { DEFAULT: "#2f5bea", 50: "#eef3ff", 100: "#dbe5ff", 600: "#2f5bea", 700: "#2547c4" },
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "Arial", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(16,24,40,.05), 0 1px 3px rgba(16,24,40,.06)" },
    },
  },
  plugins: [],
};
export default config;

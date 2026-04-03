import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        inter: ["var(--font-inter)", "sans-serif"],
      },
      colors: {
        admin: {
          primary: "#1E3A5F",
          accent: "#3B82F6",
          dark: "#0B1120",
          sidebar: "#000000",
          card: "#FFFFFF",
          bg: "#F8FAFC",
          border: "#E2E8F0",
          text: "#1E293B",
          muted: "#64748B",
          success: "#10B981",
          warning: "#F59E0B",
          danger: "#EF4444",
        },
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideIn: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(0)" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
      animation: {
        fadeIn: "fadeIn 0.4s ease-out forwards",
        slideIn: "slideIn 0.3s ease-out forwards",
        scaleIn: "scaleIn 0.3s ease-out forwards",
      },
    },
  },
  plugins: [],
};
export default config;

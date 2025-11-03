/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: "#0B1220",
        card: "#0F172A",
        card2: "#111827",
        brand: "#22C55E",
      },
      boxShadow: {
        card: "0 10px 30px rgba(0,0,0,0.35)",
      },
      borderRadius: {
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [],
};

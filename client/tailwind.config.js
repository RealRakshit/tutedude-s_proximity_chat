/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', "system-ui", "sans-serif"],
      },
      colors: {
        cosmos: {
          void: "#070712",
          panel: "#101025",
          line: "#252547",
          accent: "#8b5cf6",
          glow: "#a78bfa",
        },
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  // NOTE: Update this to include the paths to all of your component files.
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class", // 👈 أضف هذا السطر هنا لتمكين التحكم اليدوي بالوضع المظلم
  theme: {
    extend: {
      colors: {},
    },
  },
  plugins: [],
};
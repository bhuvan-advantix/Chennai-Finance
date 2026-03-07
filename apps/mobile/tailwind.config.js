/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: "class",
    content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
    presets: [require("nativewind/preset")],
    theme: {
        extend: {
            colors: {
                primary: '#7c3aed', // Violet 600
                secondary: '#4c1d95', // Violet 900
                accent: '#8b5cf6', // Violet 500
            }
        },
    },
    plugins: [],
}

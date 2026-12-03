/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: {
          950: '#0C0D0F',
          900: '#111214',
          800: '#1A1C20',
          700: '#23262C',
          600: '#2E323A',
        },
        wood: {
          300: '#E7B98A',
          400: '#D49A5E',
          500: '#C88A4B',
          600: '#A66C32',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};

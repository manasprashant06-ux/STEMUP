/** @type {import('tailwindcss').Config} */
// LOCAL HOST — Modern Purple SaaS theme.
// The app's existing utility classes (amber-*, wood-*, charcoal-*, stone-*) are
// re-pointed at the new palette, so components keep their markup and logic and
// only their appearance changes.
const purple = {
  50: '#F6F3FF',
  100: '#E9DEFF',
  200: '#D9C8FF',
  300: '#C4A9FF',
  400: '#A98AFF',
  500: '#6C3DF4',
  600: '#5B2DE0',
  700: '#4A22BD',
  800: '#3A1B94',
  900: '#2B1470',
  950: '#1B0D4A',
};

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Primary accent (was amber)
        amber: purple,
        // Secondary accent (was wood)
        wood: { ...purple, 300: '#C4A9FF', 400: '#956BFF', 500: '#8055F7', 600: '#6C3DF4' },
        // Surfaces (was charcoal)
        charcoal: {
          950: '#0D0D22',
          900: '#11112B',
          800: '#171638',
          700: '#201F47',
          600: '#2C2A5A',
        },
        // Neutrals get a faint lavender tint
        stone: {
          50: '#F8F6FF',
          100: '#F1EEFB',
          200: '#E2DEF0',
          300: '#C9C4DE',
          400: '#A29DBB',
          500: '#7F7A99',
          600: '#5E5A78',
          700: '#3F3C5A',
          800: '#2A2847',
          900: '#1B1A38',
          950: '#11112B',
        },
        brand: {
          navy: '#11112B',
          'navy-dark': '#171638',
          purple: '#6C3DF4',
          violet: '#8055F7',
          'violet-bright': '#956BFF',
          lavender: '#E9DEFF',
          'lavender-soft': '#F6F3FF',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 10px 30px -10px rgba(108, 61, 244, 0.55)',
        card: '0 10px 30px -12px rgba(8, 6, 40, 0.6)',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
// LOCAL HOST design tokens.
// Palette: Obsidian #101112 · Charcoal #242628 · Electric Yellow #FFD000 · Warm Grey #E9E5DC · Muted Grey #8C9298
// The legacy `amber`, `wood`, `stone` and `charcoal` scales are re-mapped here so every existing
// class in the app picks up the new palette without touching component logic.
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Layered dark surfaces (page → card → raised → input).
        charcoal: {
          950: '#0B0C0D',
          900: '#101112',
          800: '#171819',
          700: '#1E2022',
          600: '#242628',
        },
        ink: {
          page: '#101112',
          card: '#171819',
          raised: '#1E2022',
          input: '#131415',
          line: '#2E3033',
        },
        // Electric yellow ramp (replaces the old amber).
        amber: {
          50: '#FFFBE0',
          100: '#FFF3B0',
          200: '#FFEA80',
          300: '#FFE04D',
          400: '#FFD91A',
          500: '#FFD000',
          600: '#E0B600',
          700: '#A88700',
          800: '#6B5600',
          900: '#3D3200',
          950: '#201A00',
        },
        // The old "wood" accent now maps onto the same yellow family.
        wood: {
          300: '#FFE04D',
          400: '#FFD91A',
          500: '#E0B600',
          600: '#A88700',
        },
        // Informational / institutional accents use the muted grey rather than a blue.
        sky: {
          50: '#F6F4EF',
          100: '#ECEAE4',
          200: '#DAD7D0',
          300: '#C4C1BA',
          400: '#AEB1B4',
          500: '#8C9298',
          600: '#6A7076',
          700: '#4A4F54',
          800: '#2E3033',
          900: '#242628',
          950: '#171819',
        },
        // Warm-grey text ramp.
        stone: {
          50: '#F6F4EF',
          100: '#E9E5DC',
          200: '#DAD6CD',
          300: '#BDBAB3',
          400: '#9EA3A8',
          500: '#8C9298',
          600: '#6A7076',
          700: '#4A4F54',
          800: '#2E3033',
          900: '#242628',
          950: '#171819',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '20px',
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.04) inset, 0 12px 32px -16px rgba(0,0,0,0.7)',
        cta: '0 8px 24px -10px rgba(255,208,0,0.45)',
      },
    },
  },
  plugins: [],
};

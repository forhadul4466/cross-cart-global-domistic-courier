const { panelColors, panelBorderRadius, panelBoxShadow, panelFontFamily, panelShadow, shadcnKeyframes, shadcnAnimations } = require('../../tailwind.shared.cjs');
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ...panelColors,
      },
      borderRadius: panelBorderRadius,
      fontFamily: panelFontFamily,
      animation: {
        ...shadcnAnimations,
        'fade-in': 'fadeIn 0.25s ease-out both',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
      },
      keyframes: {
        ...shadcnKeyframes,
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      boxShadow: {
        ...panelBoxShadow,
        ...panelShadow,
      },
    },
  },
  darkMode: 'class',
  plugins: [],
};

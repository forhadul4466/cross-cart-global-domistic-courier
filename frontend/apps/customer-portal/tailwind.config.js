const { panelColors, panelBorderRadius, panelBoxShadow, panelFontFamily, panelShadow, shadcnKeyframes, shadcnAnimations } = require('../../tailwind.shared.cjs');
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}', './../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ...panelColors,
      },
      borderRadius: panelBorderRadius,
      fontFamily: panelFontFamily,
      letterSpacing: {
        pn: '0.02em',
      },
      animation: {
        ...shadcnAnimations,
        float: 'float 6s ease-in-out infinite',
        'float-slow': 'float 9s ease-in-out infinite',
        marquee: 'marquee 28s linear infinite',
        'fade-in': 'fadeIn 0.4s ease-out both',
        'fade-in-up': 'fadeInUp 0.5s ease-out both',
      },
      keyframes: {
        ...shadcnKeyframes,
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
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

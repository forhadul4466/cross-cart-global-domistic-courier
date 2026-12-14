/**
 * Cross Cart Global design tokens (TypeScript mirror).
 *
 * These values mirror `theme.css` (`:root` / `.dark`) and the Tailwind bridge
 * in `frontend/tailwind.shared.cjs`. Keep all three in sync when the design
 * system changes.
 */

export const colors = {
  /** Brand green ramp — 600 is the primary action color (#006b45). */
  brand: {
    50: '#f1f8f4',
    100: '#d9ede2',
    200: '#b3dcc6',
    300: '#7fc4a4',
    400: '#3fa87c',
    500: '#0a8a5b',
    600: '#006b45',
    700: '#005c3b',
    800: '#0a4b33',
    900: '#12352a',
    950: '#0a2419',
  },
  brandGreen: '#087f4f',
  brandRed: '#e51b23',
  brandYellow: '#f5c400',
  success: { 50: '#f0fdf4', 100: '#dcfce7', 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d' },
  warning: { 50: '#fffbeb', 100: '#fef3c7', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309' },
  danger: { 50: '#fef2f2', 100: '#fee2e2', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c' },
  /** Green-tinted neutrals (backgrounds, borders, body copy). */
  gray: {
    50: '#f6f8f7',
    100: '#eef3f0',
    200: '#e2e8f0',
    300: '#cbd5d1',
    400: '#94a3a0',
    500: '#64746d',
    600: '#4d5f58',
    700: '#3a4b44',
    800: '#233c33',
    900: '#12352a',
    950: '#0a2419',
  },
};

export const typography = {
  fontFamily: {
    sans: 'Inter, system-ui, -apple-system, sans-serif',
    heading: '"Plus Jakarta Sans", Inter, system-ui, sans-serif',
    mono: 'JetBrains Mono, monospace',
  },
  fontSize: { xs: '0.75rem', sm: '0.875rem', base: '1rem', lg: '1.125rem', xl: '1.25rem', '2xl': '1.5rem', '3xl': '1.875rem', '4xl': '2.25rem' },
  fontWeight: { normal: '400', medium: '500', semibold: '600', bold: '700' },
};

export const spacing = {
  0: '0', 1: '0.25rem', 2: '0.5rem', 3: '0.75rem', 4: '1rem',
  5: '1.25rem', 6: '1.5rem', 8: '2rem', 10: '2.5rem', 12: '3rem',
  16: '4rem', 20: '5rem', 24: '6rem',
};

/** Design-system elevation (green-tinted, calm shadows). */
export const shadows = {
  card: '0 2px 8px rgba(18, 53, 42, 0.06)',
  cardHover: '0 8px 24px rgba(18, 53, 42, 0.10)',
  brand: '0 8px 24px rgba(18, 53, 42, 0.10)',
};

/** `--radius: 0.75rem` + the v4 radius steps. */
export const borderRadius = {
  sm: 'calc(0.75rem - 4px)',
  md: 'calc(0.75rem - 2px)',
  lg: '0.75rem',
  xl: 'calc(0.75rem + 4px)',
  '2xl': 'calc(0.75rem + 8px)',
  full: '9999px',
};

export const sidebarWidth = '280px';
export const headerHeight = '64px';

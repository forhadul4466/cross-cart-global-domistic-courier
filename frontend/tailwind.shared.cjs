/**
 * Shared shadcn/ui token bridge for every Cross Cart app's tailwind.config.js.
 *
 * The panels were built on HeroUI's palette (`default-*`, `danger`, `success`
 * and `primary` DEFAULT+50 usages appear in every app's classNames). Moving to
 * shadcn/ui (Radix + cva + tokens) swaps the plugin that generated those
 * utilities, so this bridge re-issues the exact same color utilities the apps
 * already render, plus the standard shadcn token set (background, foreground,
 * card, muted, accent, border, input, ring, destructive...). Values are static
 * (light theme) — identical to what HeroUI emitted with the default light
 * theme, so no visual regression and no per-app globals migration needed.
 */

/** HeroUI default light palette — stepped neutrals used as `default-*`. */
const defaultPalette = {
  50: '#fafafa',
  100: '#f4f4f5',
  200: '#e4e4e7',
  300: '#d4d4d8',
  400: '#a1a1aa',
  500: '#71717a',
  600: '#52525b',
  700: '#3f3f46',
  800: '#27272a',
  900: '#18181b',
};

const semanticShadcn = {
  background: '#ffffff',
  foreground: '#09090b',
  card: '#ffffff',
  'card-foreground': '#09090b',
  popover: '#ffffff',
  'popover-foreground': '#09090b',
  muted: '#f4f4f5',
  'muted-foreground': '#71717a',
  accent: '#f4f4f5',
  'accent-foreground': '#18181b',
  border: '#e4e4e7',
  input: '#e4e4e7',
  ring: '#2563eb',
};

/**
 * Panel theme (shadcn/ui neutral) — Tailwind v3 bridge for the v4 tokens that
 * live in `packages/design-tokens/src/theme.css`.
 *
 * v4 maps `--color-primary: var(--primary)` in `@theme inline`. In v3 the color
 * must be a value/function in the config, so each token becomes a function.
 * The function shape matters: Tailwind passes `opacityValue` for modifiers
 * (`bg-primary/90`), which v3 can only honour by compositing through
 * `color-mix()` — this also lets `.dark` restyle everything at runtime.
 */
const panelToken = (name) => ({ opacityValue } = {}) => {
  if (opacityValue === undefined || opacityValue === null) return `var(--${name})`;
  return `color-mix(in oklab, var(--${name}) calc(${opacityValue} * 100%), transparent)`;
};

/** Tailwind `neutral` ramp — used by the HeroUI `default-*` compat palette. */
const neutralScale = {
  50: '#fafafa',
  100: '#f5f5f5',
  200: '#e5e5e5',
  300: '#d4d4d4',
  400: '#a3a3a3',
  500: '#737373',
  600: '#525252',
  700: '#404040',
  800: '#262626',
  900: '#171717',
  950: '#0a0a0a',
};

/**
 * Cross Cart brand green ramp (`primary-*` / `brand-*` / `pn-*`).
 * 600 is the design-system primary (#006b45); 900 doubles as `foreground`.
 */
const brandScale = {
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
};

/**
 * Green-tinted neutral ramp — replaces the old blue/slate legacy palettes
 * (`navy`, `ink`, `warm`) so headings/body copy match the brand.
 */
const greenNeutral = {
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
};

const panelColors = {
  /** Standard shadcn token set. */
  background: panelToken('background'),
  foreground: panelToken('foreground'),
  card: panelToken('card'),
  'card-foreground': panelToken('card-foreground'),
  popover: panelToken('popover'),
  'popover-foreground': panelToken('popover-foreground'),
  primary: {
    DEFAULT: panelToken('primary'),
    foreground: panelToken('primary-foreground'),
    ...brandScale,
  },
  secondary: {
    DEFAULT: panelToken('secondary'),
    foreground: panelToken('secondary-foreground'),
  },
  muted: {
    DEFAULT: panelToken('muted'),
    foreground: panelToken('muted-foreground'),
  },
  accent: {
    DEFAULT: panelToken('accent'),
    foreground: panelToken('accent-foreground'),
  },
  destructive: {
    DEFAULT: panelToken('destructive'),
    foreground: panelToken('destructive-foreground'),
  },
  border: panelToken('border'),
  input: panelToken('input'),
  ring: panelToken('ring'),
  'chart-1': panelToken('chart-1'),
  'chart-2': panelToken('chart-2'),
  'chart-3': panelToken('chart-3'),
  'chart-4': panelToken('chart-4'),
  'chart-5': panelToken('chart-5'),
  sidebar: panelToken('sidebar'),
  'sidebar-foreground': panelToken('sidebar-foreground'),
  'sidebar-primary': panelToken('sidebar-primary'),
  'sidebar-primary-foreground': panelToken('sidebar-primary-foreground'),
  'sidebar-accent': panelToken('sidebar-accent'),
  'sidebar-accent-foreground': panelToken('sidebar-accent-foreground'),
  'sidebar-border': panelToken('sidebar-border'),
  'sidebar-ring': panelToken('sidebar-ring'),

  /* Design-system brand tokens */
  'brand-green': panelToken('brand-green'),
  'brand-red': panelToken('brand-red'),
  'brand-yellow': panelToken('brand-yellow'),
  'soft-green': panelToken('soft-green'),
  section: panelToken('section'),

  /** Legacy palettes still referenced by panel pages/components. */
  navy: greenNeutral,
  brand: {
    DEFAULT: panelToken('primary'),
    foreground: panelToken('primary-foreground'),
    ...brandScale,
  },
  ink: greenNeutral,
  pn: {
    DEFAULT: panelToken('primary'),
    foreground: panelToken('primary-foreground'),
    ...brandScale,
  },
  warm: greenNeutral,
  default: {
    DEFAULT: neutralScale[900],
    foreground: neutralScale[50],
    ...neutralScale,
  },
  danger: {
    DEFAULT: '#dc2626',
    50: '#fef2f2',
    100: '#fee2e2',
    500: '#ef4444',
    600: '#dc2626',
    700: '#b91c1c',
  },
  success: {
    DEFAULT: panelToken('success'),
    50: '#f0fdf4',
    100: '#dcfce7',
    400: '#4ade80',
    500: '#22c55e',
    600: '#16a34a',
    700: '#15803d',
    800: '#166534',
    900: '#14532d',
  },
  warning: {
    DEFAULT: panelToken('warning'),
    50: '#fffbeb',
    100: '#fef3c7',
    400: '#fbbf24',
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
  },
  info: {
    DEFAULT: panelToken('info'),
    50: '#eff6ff',
    100: '#dbeafe',
    500: '#3b82f6',
    600: '#2563eb',
    700: '#1d4ed8',
  },
};

/** Design-system type scale: Inter for body, Plus Jakarta Sans for headings. */
const panelFontFamily = {
  sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
  heading: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
  display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
};

/** Design-system elevation: soft green-tinted card shadows. */
const panelShadow = {
  card: '0 2px 8px rgba(18, 53, 42, 0.06)',
  'card-hover': '0 8px 24px rgba(18, 53, 42, 0.10)',
  hover: '0 8px 24px rgba(18, 53, 42, 0.10)',
  brand: '0 8px 24px rgba(18, 53, 42, 0.10)',
};

module.exports = {
  /** Extend this into theme.extend.colors everywhere (public sites keep it). */
  shadcnColors: {
    ...semanticShadcn,
    destructive: {
      DEFAULT: '#dc2626',
      foreground: '#ffffff',
      50: '#fef2f2',
      100: '#fee2e2',
    },
    secondary: {
      DEFAULT: '#f4f4f5',
      foreground: '#18181b',
    },
    /** Compat: HeroUI flat chip palette the apps already use. */
    default: {
      DEFAULT: defaultPalette[900],
      foreground: '#ffffff',
      ...defaultPalette,
    },
    primary: {
      DEFAULT: '#2563eb',
      foreground: '#ffffff',
      50: '#eff6ff',
      100: '#dbeafe',
      200: '#bfdbfe',
      300: '#93c5fd',
      400: '#60a5fa',
      500: '#3b82f6',
      600: '#2563eb',
      700: '#1d4ed8',
      800: '#1e40af',
      900: '#1e3a8a',
      950: '#172554',
    },
    danger: {
      DEFAULT: '#dc2626',
      50: '#fef2f2',
      100: '#fee2e2',
      500: '#ef4444',
      600: '#dc2626',
      700: '#b91c1c',
    },
    success: {
      DEFAULT: '#16a34a',
      50: '#f0fdf4',
      100: '#dcfce7',
      500: '#22c55e',
      600: '#16a34a',
      700: '#15803d',
    },
    warning: {
      DEFAULT: '#d97706',
      50: '#fffbeb',
      100: '#fef3c7',
      500: '#f59e0b',
      600: '#d97706',
      700: '#b45309',
    },
  },

  /** shadcn keyframe/animation additions (dialog fade etc.). */
  shadcnKeyframes: {
    'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
    'fade-out': { from: { opacity: '1' }, to: { opacity: '0' } },
    'zoom-in': { from: { transform: 'scale(0.96)' }, to: { transform: 'scale(1)' } },
    'zoom-out': { from: { transform: 'scale(1)' }, to: { transform: 'scale(0.96)' } },
    'slide-in-from-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
  },
  shadcnAnimations: {
    'fade-in': 'fade-in 150ms ease-out',
    'fade-out': 'fade-out 150ms ease-in',
    'zoom-in': 'zoom-in 150ms ease-out',
    'zoom-out': 'zoom-out 150ms ease-in',
    'slide-in-right': 'slide-in-from-right 300ms cubic-bezier(0.32,0.72,0,1)',
  },

  /** Panel-only palette: everything is token-driven so `.dark` can flip it. */
  panelColors,

  /** v4 `--radius-*` mapping, spread into `theme.extend.borderRadius`. */
  panelBorderRadius: {
    sm: 'calc(var(--radius) - 4px)',
    md: 'calc(var(--radius) - 2px)',
    lg: 'var(--radius)',
    xl: 'calc(var(--radius) + 4px)',
    '2xl': 'calc(var(--radius) + 8px)',
  },

  /** v4 elevation tokens, spread into `theme.extend.boxShadow`. */
  panelBoxShadow: {
    '3xl': '0vw 0vw 0.5vw 0vw rgb(32 32 32 / 12%)',
    '4xl': '0vw 0vw 0.5vw 0vw rgb(32 32 32 / 20%)',
    '5xl': '0vw 0.5vw 0.5vw 0vw rgb(32 32 32 / 16%)',
  },

  /** Design-system type tokens, spread into `theme.extend.fontFamily`. */
  panelFontFamily,

  /** Design-system elevation tokens, spread into `theme.extend.boxShadow`. */
  panelShadow,

  /** Cross Cart brand ramp, reused by docs/tools that need raw values. */
  brandScale,
};

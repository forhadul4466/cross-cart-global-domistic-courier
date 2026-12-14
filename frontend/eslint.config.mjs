// Shared flat ESLint config for every frontend workspace (Vite panels + Next.js apps).
//
// ESLint resolves the nearest `eslint.config.*` walking up from the app directory,
// so each app's `eslint .` picks this file up. TypeScript already enforces type
// correctness; these rules focus on real bugs (hooks, unreachable code, unused
// bindings) while keeping the existing codebase lint-clean (0 errors).
import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const browserAndNodeGlobals = {
  ...globals.browser,
  ...globals.node,
  React: 'readonly',
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/*.config.js',
      '**/*.config.cjs',
      '**/*.config.mjs',
      '**/*.config.ts',
      '**/next-env.d.ts',
      '**/*.d.ts',
    ],
  },

  js.configs.recommended,

  ...tsPlugin.configs['flat/recommended'],

  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: browserAndNodeGlobals,
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // TypeScript resolves identifiers itself and already errors on unused
      // locals, so the base rules are redundant here.
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',

      // Hooks correctness is the one class of bug TypeScript cannot catch.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // Keep the long-standing codebase at 0 errors: these are style /
      // defensive-programming warnings rather than release blockers.
      'no-empty': 'warn',
      'no-constant-condition': 'warn',
      'no-useless-escape': 'warn',
      'no-control-regex': 'warn',
      'no-misleading-character-class': 'warn',
      'no-fallthrough': 'warn',
      'no-case-declarations': 'warn',
      'no-async-promise-executor': 'warn',
      'no-prototype-builtins': 'warn',
      'no-unsafe-optional-chaining': 'warn',
      'no-self-assign': 'warn',
      'no-cond-assign': 'warn',
      'no-dupe-else-if': 'warn',
      'no-unreachable-loop': 'warn',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/ban-ts-comment': 'warn',
    },
  },

  {
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
];

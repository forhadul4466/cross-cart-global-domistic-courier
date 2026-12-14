// Flat ESLint config — mirrors the previous .eslintrc.json rules.
//
// ESLint 8.57 auto-detects flat config by searching for eslint.config.* from
// the cwd upward. Without this file, a config in a PARENT directory outside
// the repo could be picked up and silently change lint behaviour, so the repo
// pins its own config here (local and CI both resolve this one first).

import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'prisma/**', 'frontend/**', 'coverage/**'],
  },

  // eslint:recommended (same as .eslintrc "extends")
  js.configs.recommended,

  // plugin:@typescript-eslint/recommended
  ...tsPlugin.configs['flat/recommended'],

  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      'no-console': 'warn',
    },
  },
];

import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { plugin as acs, ruleConfig as acsRules } from './lint/rules.mjs';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': 'warn',
    },
  },
  {
    // Disable react-refresh rule for UI components that export variants
    files: ['**/components/ui/**/*.{ts,tsx}', '**/contexts/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  // Bug rules: each stops a bug this site shipped and fixed (lint/BUG-RULES.md).
  { files: ['src/**/*.{ts,tsx}'], plugins: { acs }, rules: acsRules },
  // The one place each pattern is allowed.
  { files: ['src/app/services/config.ts'], rules: { 'acs/env-from-config': 'off' } },
  // The api client's own tests exercise its includeAuth default.
  { files: ['src/app/services/__tests__/api.test.ts'], rules: { 'acs/public-calls-say-no-auth': 'off' } },
  // Tests seed storage directly to model what a browser already holds.
  { files: ['src/**/__tests__/**'], rules: { 'acs/token-storage-follows-remember-me': 'off' } },
  // AuthContext decides who may change the site's pages; the tests describe callers.
  {
    files: ['src/app/contexts/AuthContext.tsx', 'src/**/__tests__/**'],
    rules: { 'acs/site-page-edits-via-auth': 'off' },
  },
  // Only the app shell must not gate on sign-in; editor controls may.
  { files: ['src/**'], ignores: ['src/app/App.tsx'], rules: { 'acs/no-auth-gate-in-app-shell': 'off' } }
);

import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

/** The rules of Obsidian's plugin review, on the files that the review reads. */
export default defineConfig([
  globalIgnores(['main.js', 'build', 'docs', 'scripts', 'tests', '**/*.mjs']),
  { languageOptions: { parserOptions: { projectService: true } } },
  ...obsidianmd.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      // Obsidian's review skips this one too.
      '@typescript-eslint/no-base-to-string': 'off',
      // These settings need Obsidian 1.13, and older versions need the present ones.
      'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
    },
  },
  {
    files: ['package.json'],
    // The suggested packages measure some emoji and scripts differently, which moves table columns.
    rules: { 'depend/ban-dependencies': ['error', { allowed: ['string-width'] }] },
  },
]);

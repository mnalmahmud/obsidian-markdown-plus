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
      // The review also reports these where the published rules do not.
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='createElement']",
          message: 'Use createEl, createDiv or createSpan.',
        },
        {
          selector:
            "MemberExpression[object.name='activeWindow'][property.name=/Timeout$|Interval$|AnimationFrame$/]",
          message: 'Use the timers of window.',
        },
        {
          selector: 'Literal[regex.flags=/v/]',
          message: 'Obsidian runs on iOS 15.6, which reads this flag as an error.',
        },
      ],
    },
  },
]);

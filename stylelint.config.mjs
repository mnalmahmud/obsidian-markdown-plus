/** The CSS rules of Obsidian's plugin review. */
export default {
  extends: 'stylelint-config-obsidianmd',
  rules: {
    // Prettier formats the file, and the review doesn't report these.
    'at-rule-empty-line-before': null,
    'comment-empty-line-before': null,
    'rule-empty-line-before': null,
    'no-descending-specificity': null,
    // The review warns about `break-inside`, so the styles use its older name.
    'property-no-deprecated': null,
  },
};

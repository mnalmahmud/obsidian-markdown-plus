/** The formatter receives our versioned CLDR rules; its convenience locale catalogue is unused. */
export const customRbnfRules = {
  name: 'custom-rbnf-rules',
  setup(build) {
    build.onLoad({ filter: /cldr-spellout\/dist\/esm\/localeData\.js$/ }, () => ({
      contents: `export const localeData = new Proxy({}, {
        get() { throw Error('Use the bundled CLDR rule constructor, not fromLocale'); },
        ownKeys() { throw Error('The convenience locale catalogue is not bundled'); }
      });`,
      loader: 'js',
    }));
  },
};

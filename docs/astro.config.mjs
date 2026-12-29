import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// GitHub sets this while it builds the site.
const repository = process.env.GITHUB_REPOSITORY;
const site = process.env.PAGES_ORIGIN || undefined,
  base = process.env.PAGES_BASE_PATH || '/';
// Other sites need the full address of the picture that they show with a link.
const picture = site && new URL(`${base.replace(/\/$/, '')}/social.png`, site).href;
const meta = (attrs) => ({ tag: 'meta', attrs });

export default defineConfig({
  site,
  base,
  devToolbar: { enabled: false },
  integrations: [
    starlight({
      title: 'Markdown Plus',
      expressiveCode: { styleOverrides: { borderRadius: '0.375rem' } },
      customCss: ['./src/styles/site.css'],
      components: {
        EditLink: './src/components/EditLink.astro',
        Hero: './src/components/Hero.astro',
      },
      head: picture
        ? [
            meta({ property: 'og:image', content: picture }),
            meta({ property: 'og:image:width', content: '1200' }),
            meta({ property: 'og:image:height', content: '630' }),
            meta({
              property: 'og:image:alt',
              content: 'Markdown Plus, and a note with a numbered figure and table.',
            }),
          ]
        : [],
      ...(repository && {
        social: [{ icon: 'github', label: 'GitHub', href: `https://github.com/${repository}` }],
        editLink: { baseUrl: `https://github.com/${repository}/edit/main/docs/` },
      }),
      sidebar: [
        { label: 'Start', items: ['getting-started', 'first-report', 'cheat-sheet'] },
        {
          label: 'Write',
          items: [
            'guide/text',
            'guide/lists',
            'guide/tables',
            'guide/callouts',
            'guide/images',
            'guide/code',
            'guide/layout',
          ],
        },
        {
          label: 'Number and cite',
          items: [
            'guide/figures',
            'guide/sections',
            'guide/equations',
            'guide/footnotes',
            'guide/citations',
            'guide/long-documents',
          ],
        },
        {
          label: 'Do more',
          items: ['guide/reuse', 'guide/properties', 'guide/languages'],
        },
        {
          label: 'Reference',
          items: [
            'reference/attributes',
            'reference/note-properties',
            'reference/commands',
            'reference/limits',
          ],
        },
      ],
    }),
  ],
});

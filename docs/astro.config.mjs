import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// GitHub sets this while it builds the site.
const repository = process.env.GITHUB_REPOSITORY;

export default defineConfig({
  site: process.env.PAGES_ORIGIN,
  base: process.env.PAGES_BASE_PATH || '/',
  devToolbar: { enabled: false },
  integrations: [
    starlight({
      title: 'Markdown Plus',
      expressiveCode: { styleOverrides: { borderRadius: '0.375rem' } },
      customCss: ['./src/styles/site.css'],
      ...(repository && {
        social: [{ icon: 'github', label: 'GitHub', href: `https://github.com/${repository}` }],
      }),
      sidebar: [
        { label: 'Start', items: ['getting-started', 'cheat-sheet'] },
        {
          label: 'Write',
          items: [
            'guide/text',
            'guide/lists',
            'guide/tables',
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

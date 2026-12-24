import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: process.env.PAGES_ORIGIN,
  base: process.env.PAGES_BASE_PATH || '/',
  devToolbar: { enabled: false },
  integrations: [
    starlight({
      title: 'Extended Markdown',
      sidebar: [{ label: 'Features', items: [{ autogenerate: { directory: 'features' } }] }],
    }),
  ],
});

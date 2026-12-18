import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

// For GitHub Pages:
// 1) set site to https://<YOUR_GITHUB_USERNAME>.github.io
// 2) set base to /<YOUR_REPO_NAME>
// Astro needs this so links + assets work correctly on Pages.
const site = process.env.SITE_URL || 'https://rohan-chandrashekar.github.io';
const base = process.env.BASE_PATH || '/';

const BROWSER_TARGETS = ['chrome87', 'edge88', 'firefox78', 'safari14'];

export default defineConfig({
  site,
  base,
  // Tailwind runs through postcss.config.cjs (Vite picks it up automatically).
  integrations: [sitemap(), react()],
  trailingSlash: 'always',
  // Keep the same browser support as the Astro 5 build (Safari 14+, Chrome/Edge 87+, Firefox 78+).
  vite: {
    build: {
      target: BROWSER_TARGETS,
      cssTarget: BROWSER_TARGETS
    }
  }
});

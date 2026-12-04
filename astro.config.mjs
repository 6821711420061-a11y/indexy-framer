import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  trailingSlash: 'ignore',
  vite: {
    build: {
      cssMinify: 'esbuild',
    },
  },
});

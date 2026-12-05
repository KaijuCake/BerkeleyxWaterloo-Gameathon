import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        campusRun: fileURLToPath(new URL('./campus-run/index.html', import.meta.url)),
      },
    },
  },
});

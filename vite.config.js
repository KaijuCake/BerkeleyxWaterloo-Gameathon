import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { rivalPlan } from './server/rival-plan.js';

export default defineConfig(({ mode }) => {
  function install(server) {
    if (!process.env.OPENAI_API_KEY) {
      const local = loadEnv(mode, process.cwd(), 'RIVAL_ENV_DIR');
      const directory = resolve(process.cwd(), process.env.RIVAL_ENV_DIR || local.RIVAL_ENV_DIR || '.');
      const key = loadEnv(mode, directory, 'OPENAI_API_KEY').OPENAI_API_KEY;
      if (key) process.env.OPENAI_API_KEY = key;
    }
    server.middlewares.use(rivalPlan);
  }
  return {
    plugins: [{ name: 'campus-rival-planner', configureServer: install, configurePreviewServer: install }],
    build: { rolldownOptions: { input: {
      game: fileURLToPath(new URL('./index.html', import.meta.url)),
      campusRun: fileURLToPath(new URL('./campus-run/index.html', import.meta.url)),
    } } },
  };
});

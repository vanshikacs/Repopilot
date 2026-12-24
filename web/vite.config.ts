import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type UserConfig } from 'vite';

// `test` is read by Vitest at runtime; Vite ignores it. It is attached through a cast because the
// monorepo can resolve two Vite versions (Vite 6 for the app, Vitest's own), which makes the types clash.
const config = {
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': { target: process.env.VITE_DEV_API ?? 'http://127.0.0.1:8787', changeOrigin: true } } },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts'], css: false }
};

export default defineConfig(config as UserConfig);

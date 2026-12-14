import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, /api goes to the existing StemUp server (default :4000). Override with VITE_API_PROXY in .env.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    // host: true also serves on your local network, so you can open it on a phone.
    server: { host: true, proxy: { '/api': { target: env.VITE_API_PROXY || 'http://localhost:4000', changeOrigin: true } } },
    build: { chunkSizeWarningLimit: 1400 },
  };
});

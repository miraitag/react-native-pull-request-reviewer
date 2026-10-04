import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_PORT = process.env.SERVER_PORT ?? '4317';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': `http://127.0.0.1:${API_PORT}` },
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});

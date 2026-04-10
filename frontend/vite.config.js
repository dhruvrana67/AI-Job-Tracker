import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dns from 'node:dns';

dns.setDefaultResultOrder('ipv4first');

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Catch any request starting with /api and forward it to the backend
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        // This removes the '/api' part before sending it to FastAPI
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  }
});

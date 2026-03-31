import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import dns from 'node:dns';

// Force Vite to resolve 'localhost' to 127.0.0.1
dns.setDefaultResultOrder('ipv4first');

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
  },
})
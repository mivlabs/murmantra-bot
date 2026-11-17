import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Порт сервера в dev (PORT в .env, по умолчанию 3000). Vite проксирует на него /api и /share
// (картинки для сторис),
// вне Telegram сервер авторизует через DEV_AUTH_USER_ID.
const API_TARGET = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Для туннеля (cloudflared) к dev-серверу: Telegram открывает Mini App по внешнему https-адресу.
    allowedHosts: true,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
      '/share': { target: API_TARGET, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});

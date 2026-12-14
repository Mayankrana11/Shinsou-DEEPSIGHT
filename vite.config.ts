import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Dev-only proxy for Chess.com live/daily callback endpoint (bypasses browser CORS during local dev)
      '/api/chesscom-callback': {
        target: 'https://www.chess.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/chesscom-callback/, '/callback'),
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          chess: ['chess.js'],
          icons: ['lucide-react'],
        },
      },
    },
  },
});

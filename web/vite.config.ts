import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Built output is served by Flask under /app/ (see serve_spa in app.py); in dev
// the Vite server proxies API and media calls to the Flask process.
export default defineConfig({
  plugins: [react()],
  base: '/app/',
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5151', changeOrigin: false },
      '/media': { target: 'http://localhost:5151', changeOrigin: false },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
})

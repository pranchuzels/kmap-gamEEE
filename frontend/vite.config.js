import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import process from 'node:process'


// https://vite.dev/config/
export default defineConfig({
  base: process.env.VERCEL ? '/' : '/kmapgameee/',
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    port: 5183,
    strictPort: true,
    allowedHosts: ['digital.eee.upd.edu.ph'],
    proxy: {
      '/kmapgameee/api': {
        target: process.env.KMAP_API_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/kmapgameee\/api/, ''),
      },
    },
  },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // GitHub Pages serve il sito da https://<utente>.github.io/EasyScore/
  base: command === 'build' ? '/EasyScore/' : '/',
  server: {
    port: 3000,
    open: true,
    // Relay degli occhiali (sync-relay.mjs, porta 8787) sulla stessa origine: ws(s)://<host>/relay
    proxy: {
      '/relay': { target: 'ws://127.0.0.1:8787', ws: true, changeOrigin: true }
    }
  }
}))

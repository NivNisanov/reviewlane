import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const r = (p: string) => resolve(fileURLToPath(new URL('.', import.meta.url)), p)

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': r('src') } },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: r('index.html'),
        pricing: r('pricing.html'),
        terms: r('terms.html'),
        refund: r('refund.html'),
        privacy: r('privacy.html'),
      },
    },
  },
})

import { defineConfig } from 'vite'

// The mGBA core uses threads, which need a cross-origin isolated page.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  server: { headers: isolation, port: 5173 },
  preview: { headers: isolation },
  optimizeDeps: { exclude: ['@thenick775/mgba-wasm'] },
  build: { target: 'es2022' },
})

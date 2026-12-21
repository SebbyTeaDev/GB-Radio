import { createRequire } from 'node:module'
import { defineConfig } from 'vite'

const csp: string = createRequire(import.meta.url)('./csp.cjs')

// The mGBA core uses threads, which need a cross-origin isolated page.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  server: { headers: isolation, port: 5173 },
  preview: { headers: isolation },
  optimizeDeps: { exclude: ['@thenick775/mgba-wasm'] },
  plugins: [
    {
      // The built page carries its Content-Security-Policy (see csp.cjs). The
      // dev server is left without one: its live-reload needs more than the
      // policy allows.
      name: 'content-security-policy',
      apply: 'build',
      transformIndexHtml: (html) =>
        html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`),
    },
  ],
  build: { target: 'es2022' },
})

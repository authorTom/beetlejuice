import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server serves the SPA on 5173 and proxies everything the API owns to
// the Node server on 8080 (`npm run dev` starts both). In production a single
// Node process serves both the built bundle and the API, so no proxy exists.
// Where the API lives. Overridable so the dev-proxy check can run against its
// own ports without colliding with a dev server someone already has open.
const API_TARGET = process.env.BEETLEJUICE_API_TARGET || 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // changeOrigin is deliberately off. It rewrites the forwarded Host header to
    // the target (localhost:8080) while the browser's Origin header stays
    // localhost:5173 — and the API refuses a write whose Origin and Host
    // disagree, which would make every form in dev fail with "Cross-origin
    // request refused". Leaving Host alone keeps the two in step.
    proxy: {
      '/api': { target: API_TARGET },
      // Uploaded screenshots are streamed by the API, not built into the bundle.
      '/uploads': { target: API_TARGET },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})

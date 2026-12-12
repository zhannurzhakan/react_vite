import { defineConfig } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'react-vite',
    compatibilityDate: '2026-12-08',
    entrypoint,
    assets: {
      notFoundHandling: 'single-page-application',
      // /.well-known/* тоже идёт в Worker: он отвечает 404, а не отдаёт index.html.
      runWorkerFirst: ['/api/*', '/.well-known/*'],
    },
  },
})

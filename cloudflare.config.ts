import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'react-vite',
    compatibilityDate: '2026-12-08',
    entrypoint,
    // База D1. Если её нет, Cloudflare создаст её при публикации (см. README).
    env: {
      DB: bindings.d1({ name: 'samgau-hr' }),
      // Workers AI для консультанта. Локально ходит в настоящий Cloudflare (нужна сеть и вход в аккаунт).
      AI: bindings.ai({ dev: { remote: true } }),
    },
    assets: {
      notFoundHandling: 'single-page-application',
      // /.well-known/* тоже идёт в Worker: он отвечает 404, а не отдаёт index.html.
      runWorkerFirst: ['/api/*', '/.well-known/*'],
    },
  },
})

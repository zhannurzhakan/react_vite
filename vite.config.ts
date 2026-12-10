import { release } from 'node:os'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Cloudflare's local runtime (workerd) needs macOS 13.5+ (Darwin 22.6+).
const [darwinMajor, darwinMinor] = release().split('.').map(Number)
const lacksWorkerd =
  process.platform === 'darwin' &&
  (darwinMajor < 22 || (darwinMajor === 22 && darwinMinor < 6))

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => {
  // On an older macOS, dev and preview run the frontend only, without the Worker.
  // The build still uses the Cloudflare plugin, which needs no local runtime.
  const frontendOnly = lacksWorkerd && command === 'serve'

  if (frontendOnly) {
    console.warn('macOS is older than 13.5: running without the Worker, /api/* is unavailable.')
  }

  return {
    plugins: [
      react(),
      // Runtime types come from @cloudflare/workers-types (see tsconfig.worker.json),
      // because generating them requires workerd.
      !frontendOnly && cloudflare({ types: { includeRuntime: false } }),
    ],
    build:
      frontendOnly && isPreview
        ? { outDir: '.cloudflare/output/v1/workers/default/assets' }
        : undefined,
  }
})

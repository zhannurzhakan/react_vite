import { release } from 'node:os'
import path from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Cloudflare's local runtime (workerd) needs macOS 13.5+ (Darwin 22.6+).
const [darwinMajor, darwinMinor] = release().split('.').map(Number)
const lacksWorkerd =
  process.platform === 'darwin' &&
  (darwinMajor < 22 || (darwinMajor === 22 && darwinMinor < 6))

// Stand-in for the Worker in `vite dev` without workerd: runs it in Node.
// It covers only what a plain fetch handler needs: no bindings, no `env`.
function workerInNode(): Plugin {
  return {
    name: 'worker-in-node',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const { default: worker } = await server.ssrLoadModule('/worker/index.ts')
          const chunks: Uint8Array[] = []
          for await (const chunk of req) chunks.push(chunk)
          const response: Response = await worker.fetch(
            new Request(new URL(req.originalUrl ?? '/api', 'http://localhost'), {
              method: req.method,
              body: chunks.length ? Buffer.concat(chunks) : undefined,
            }),
          )
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => {
  // On an older macOS, dev and preview run without the Cloudflare plugin.
  // The build still uses it, which needs no local runtime.
  const withoutWorkerd = lacksWorkerd && command === 'serve'

  if (withoutWorkerd) {
    console.warn(
      isPreview
        ? 'macOS is older than 13.5: preview runs without the Worker, /api/* is unavailable.'
        : 'macOS is older than 13.5: the Worker runs in Node instead of workerd.',
    )
  }

  return {
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    plugins: [
      react(),
      tailwindcss(),
      // Runtime types come from @cloudflare/workers-types (see tsconfig.worker.json),
      // because generating them requires workerd.
      withoutWorkerd ? workerInNode() : cloudflare({ types: { includeRuntime: false } }),
    ],
    build:
      withoutWorkerd && isPreview
        ? { outDir: '.cloudflare/output/v1/workers/default/assets' }
        : undefined,
  }
})

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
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
// Bindings: `DB` is SQLite in memory with the migrations applied (dev/node-d1.ts), empty on every
// dev server start (the Worker fills it on the first request); `RESET_KEY` comes from the shell:
// `RESET_KEY=any-test-key npm run dev`. `AI` is Workers AI over REST (dev/node-ai.ts), only when
// CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are set: the remote AI binding needs workerd.
function workerInNode(): Plugin {
  let env: Promise<unknown> | undefined

  return {
    name: 'worker-in-node',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          env ??= Promise.all([server.ssrLoadModule('/dev/node-d1.ts'), server.ssrLoadModule('/dev/node-ai.ts')]).then(
            ([d1, ai]) => ({
              DB: d1.createNodeD1(),
              RESET_KEY: process.env.RESET_KEY,
              // Консультант: без CLOUDFLARE_ACCOUNT_ID и CLOUDFLARE_API_TOKEN отвечает «временно недоступен».
              AI: ai.createRestAi({ accountId: process.env.CLOUDFLARE_ACCOUNT_ID, apiToken: process.env.CLOUDFLARE_API_TOKEN }),
            }),
          )
          const { default: worker } = await server.ssrLoadModule('/worker/index.ts')
          const chunks: Uint8Array[] = []
          for await (const chunk of req) chunks.push(chunk)
          const response: Response = await worker.fetch(
            new Request(new URL(req.originalUrl ?? '/api', 'http://localhost'), {
              method: req.method,
              // Заголовки нужны Worker'у: например, ключ перегенерации.
              headers: Object.entries(req.headers).flatMap(([name, value]) =>
                value === undefined ? [] : [[name, Array.isArray(value) ? value.join(', ') : value] as [string, string]],
              ),
              body: chunks.length ? Buffer.concat(chunks) : undefined,
            }),
            await env,
          )
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          // Браузер оборвал запрос (перезагрузка страницы): отвечать уже некому, это не ошибка.
          if (req.destroyed || (error as Error).message === 'aborted') return
          next(error)
        }
      })
    },
  }
}

// The Content-Security-Policy in public/_headers allows inline scripts only by
// hash. Fill in the hashes from the built index.html, so editing the theme
// script there cannot silently get it blocked.
function inlineScriptHashes(): Plugin {
  return {
    name: 'inline-script-hashes',
    applyToEnvironment: (environment) => environment.name === 'client',
    async writeBundle({ dir }, bundle) {
      const page = bundle['index.html']
      if (!dir || page?.type !== 'asset') return

      const hashes = [...String(page.source).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
        ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
      )
      const file = path.join(dir, '_headers')
      const headers = await readFile(file, 'utf8')
      await writeFile(file, headers.replace(/(script-src 'self') __INLINE_SCRIPT_HASH__/, `$1 ${hashes.join(' ')}`))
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
      inlineScriptHashes(),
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

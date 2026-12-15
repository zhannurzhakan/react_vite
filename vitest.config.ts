import { defineConfig } from 'vitest/config'

// Тесты идут в Node и не зависят от Cloudflare: база заменена SQLite в памяти.
export default defineConfig({
  test: { include: ['{worker,shared,dev,src}/**/*.test.ts'] },
})

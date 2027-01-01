// npm run test:e2e [names] — starts a fresh local studio with sample data and runs every browser test, four at a time.
// A slower computer can run fewer at once (E2E_WORKERS) and give each one longer (E2E_LIMIT, in seconds).
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// E2E_PORT lets two runs share a computer.
const port = Number(process.env.E2E_PORT ?? 5196), workers = Number(process.env.E2E_WORKERS ?? 4), limit = Number(process.env.E2E_LIMIT ?? 100)
process.env.APP_URL = `http://127.0.0.1:${port}`
const dir = fileURLToPath(new URL('.', import.meta.url)), only = process.argv.slice(2)
const names = readdirSync(dir).filter((f) => f.endsWith('.mjs') && !['run.mjs', 'kit.mjs'].includes(f)).map((f) => f.slice(0, -4)).filter((n) => !only.length || only.includes(n))
const app = spawn(process.execPath, [fileURLToPath(new URL('../../scripts/local/dev.mjs', import.meta.url))], { env: { ...process.env, APP_PORT: String(port), BACKEND_PORT: String(port + 49200) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok, no) => { app.stdout.on('data', (d) => String(d).includes('Local studio') && ok()); app.on('exit', () => no(new Error('local app did not start'))) })
const { open } = await import('./kit.mjs')
const warm = await open(); await warm.close()
let failed = 0
const queue = [...names]
const worker = async () => {
  for (let n; (n = queue.shift()); ) {
    const t = Date.now(); let timer
    try {
      const { default: run } = await import(`./${n}.mjs`)
      await Promise.race([run(open), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`took longer than ${limit} s`)), limit * 1000) })])
      console.log(`pass  ${n}  ${((Date.now() - t) / 1000).toFixed(1)} s`)
    } catch (e) { failed++; console.log(`FAIL  ${n}\n${String(e.stack ?? e).slice(0, 1500)}\n`) } finally { clearTimeout(timer) }
  }
}
await Promise.all(Array.from({ length: workers }, worker))
app.kill()
console.log(failed ? `${failed} of ${names.length} failed` : `all ${names.length} passed`)
process.exit(failed ? 1 : 0)

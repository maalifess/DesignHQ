// npm run dev:local — the app with sample data on this computer only. Nothing touches the real studio.
import { createServer } from 'vite'
import { createBackend } from './backend.mjs'
import { LOCAL_USER, seed } from './seed.mjs'

const port = Number(process.env.APP_PORT ?? 5199)
const backend = await createBackend({ port: Number(process.env.BACKEND_PORT ?? 54399) })
if (!process.argv.includes('--empty')) await seed(backend.url)
process.env.VITE_SUPABASE_URL = backend.url
process.env.VITE_SUPABASE_ANON_KEY = 'local'
const vite = await createServer({ server: { port, strictPort: true, host: '127.0.0.1' } })
await vite.listen()
console.log(`\n  Local studio: http://127.0.0.1:${port}\n  Sign in with ${LOCAL_USER.email} / ${LOCAL_USER.password}\n`)

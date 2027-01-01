// Opens the local studio in the installed Edge/Chrome, signed in, and records anything that goes wrong.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'

export const APP = process.env.APP_URL ?? 'http://127.0.0.1:5199'
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
export async function open({ width = 1360, height = 860, theme = 'light', signIn = true, mobile = false, app = APP } = {}) {
  const browser = await chromium.launch(exe ? { executablePath: exe } : { channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: mobile, isMobile: mobile, acceptDownloads: true })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_INTERNET|status of 40[06]/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 400)}`) })
  page.setDefaultTimeout(8000)
  page.setDefaultNavigationTimeout(30_000) // a studio that has only just started is slow to answer the first time
  if (signIn) try {
    await page.goto(app)
    await page.getByLabel('Email').fill(LOCAL_USER.email)
    await page.getByLabel('Password', { exact: true }).fill(LOCAL_USER.password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
  } catch (e) { await browser.close(); throw e }
  /** Elements that make the page scroll sideways. Should be empty. */
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => `${e.tagName}.${String(e.className).slice(0, 80)}`) : [])
  return { browser, context, page, problems, overflow, go: (p) => page.goto(app + p), close: () => browser.close() }
}

/** A studio of its own: for tests about signing up, or that empty the trash. Its port moves along with E2E_PORT, so two runs never meet. */
export async function ownStudio(usual, { empty = true } = {}) {
  const port = usual + Number(process.env.E2E_PORT ?? 5196) - 5196
  const server = spawn(process.execPath, [fileURLToPath(new URL('../../scripts/local/dev.mjs', import.meta.url)), ...(empty ? ['--empty'] : [])], { env: { ...process.env, APP_PORT: String(port), BACKEND_PORT: String(port + 49200) }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes('Local studio') && ok()); server.on('exit', () => no(new Error('local app did not start'))) })
  return { app: `http://127.0.0.1:${port}`, backend: `http://127.0.0.1:${port + 49200}`, stop: () => server.kill() }
}

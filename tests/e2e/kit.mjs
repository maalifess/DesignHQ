// Opens the local studio in the installed Edge/Chrome, signed in, and records anything that goes wrong.
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'

export const APP = process.env.APP_URL ?? 'http://127.0.0.1:5199'
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
export async function open({ width = 1360, height = 860, theme = 'light', signIn = true, mobile = false } = {}) {
  const browser = await chromium.launch(exe ? { executablePath: exe } : { channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: mobile, isMobile: mobile, acceptDownloads: true })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_INTERNET|status of 40[06]/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 400)}`) })
  page.setDefaultTimeout(8000)
  if (signIn) try {
    await page.goto(APP)
    await page.getByLabel('Email').fill(LOCAL_USER.email)
    await page.getByLabel('Password', { exact: true }).fill(LOCAL_USER.password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
  } catch (e) { await browser.close(); throw e }
  /** Elements that make the page scroll sideways. Should be empty. */
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => `${e.tagName}.${String(e.className).slice(0, 80)}`) : [])
  return { browser, context, page, problems, overflow, go: (p) => page.goto(APP + p), close: () => browser.close() }
}

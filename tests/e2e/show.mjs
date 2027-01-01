// Portfolio: pieces, their order, the public page, and the trash.
import assert from 'node:assert/strict'
import { ownStudio } from './kit.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64')
export default async function (open) {
  const tag = `show${Date.now().toString(36)}`, slug = `ariba-${tag}`
  // It publishes the page and deletes for good, so it can't share a studio with the other tests.
  const { app, stop } = await ownStudio(5193, { empty: false })
  const s = await open({ app }).catch((e) => { stop(); throw e })
  const { page, go, problems, overflow } = s
  const toast = (t) => page.getByText(t, { exact: true }).first().waitFor()
  const gone = () => page.getByRole('dialog').waitFor({ state: 'detached' })
  // An open menu closes when the page scrolls or gets shorter, so open it again if that happens.
  const choose = async (label, item) => {
    const b = page.getByRole('button', { name: label }), it = page.getByRole('menuitem', { name: item })
    for (let i = 0; ; i++) {
      await b.scrollIntoViewIfNeeded(); await page.waitForTimeout(120)
      try { if (!(await it.isVisible())) await b.click(); await it.click({ timeout: 1500 }); return } catch (e) { if (i === 4) throw e }
    }
  }
  let visitor
  try {
    // Two pieces: one by hand with an upload, one from a collection.
    await go('/portfolio?new=1')
    await page.getByRole('heading', { name: 'New piece' }).waitFor()
    await page.getByRole('button', { name: 'Add piece' }).last().click()
    await page.getByText('Give the piece a title.').waitFor()
    await page.getByLabel('Title').fill(`${tag} one`)
    await page.getByLabel('Year').fill('20'); await page.getByText('Use a four-digit year, such as 2026.').waitFor(); await page.getByLabel('Year').fill('2026')
    await page.getByLabel('Upload pictures').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }])
    await page.getByRole('button', { name: 'More for picture 2' }).waitFor()
    await page.getByLabel('Describe this picture').first().fill('First'); await page.getByLabel('Describe this picture').nth(1).fill('Second')
    await choose('More for picture 2', 'Use as cover')
    assert.equal(await page.getByLabel('Describe this picture').first().inputValue(), 'Second')
    await page.getByRole('button', { name: 'Add piece' }).last().click(); await toast('Piece added'); await gone()
    await page.getByRole('button', { name: 'From a collection' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Velvet Study/ }).click()
    assert.equal(await page.getByLabel('Title').inputValue(), 'Velvet Study')
    await page.getByLabel('Title').fill(`${tag} two`)
    await page.getByRole('button', { name: 'Add piece' }).last().click(); await page.getByRole('button', { name: `Edit ${tag} two` }).waitFor(); await gone()

    // Order by menu, by keyboard drag, and it is still so after a reload.
    const names = async () => (await page.locator('ol h2').allTextContents()).filter((t) => t.startsWith(tag)).map((t) => t.slice(tag.length + 1))
    const saved = () => page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('portfolio_pieces'))
    await Promise.all([saved(), choose(`More for ${tag} two`, 'Move earlier')])
    assert.deepEqual(await names(), ['two', 'one'])
    await page.getByRole('button', { name: `Reorder ${tag} two` }).focus()
    await page.keyboard.press('Space'); await page.waitForTimeout(250); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300)
    await page.getByText(/^show.* two is over place/).waitFor({ state: 'attached' })
    await page.keyboard.press('Escape'); await page.getByText(`${tag} two put back.`).waitFor({ state: 'attached' })
    const order = await names()
    await page.reload(); await page.getByRole('button', { name: `Edit ${tag} one` }).waitFor()
    assert.deepEqual(await names(), order)

    // Publish, and look at it signed out.
    await page.getByRole('button', { name: 'Page details' }).click()
    await page.getByLabel('Web address').fill('a'); await page.getByText('Use at least 3 letters or numbers.').waitFor(); await page.getByLabel('Web address').fill(slug)
    await page.getByLabel('Page title').fill(`${tag} studio`)
    await page.getByLabel('Public email').fill('not an email'); await page.getByText('That email address doesn’t look right.').waitFor(); await page.getByLabel('Public email').fill('hi@ariba.test')
    await page.getByLabel('Instagram').fill('https://evil.test/ariba'); await page.getByText('Use your Instagram name', { exact: false }).waitFor(); await page.getByLabel('Instagram').fill('instagram.com/ariba.atelier')
    await page.getByRole('button', { name: 'Save details' }).click(); await toast('Page details saved'); await gone()
    const publish = page.getByRole('switch', { name: 'Publish your page' })
    if (!(await publish.isChecked())) { await publish.click(); await toast('Page published') }
    visitor = await open({ signIn: false, app })
    await visitor.go(`/p/${slug}`)
    await visitor.page.getByRole('heading', { level: 1, name: `${tag} studio` }).waitFor()
    assert.equal(await visitor.page.locator('h1').count(), 1)
    assert.equal(await visitor.page.getByRole('link', { name: '@ariba.atelier on Instagram' }).getAttribute('href'), 'https://www.instagram.com/ariba.atelier/')
    const spread = visitor.page.getByRole('article', { name: `${tag} one` })
    const fileUrl = await spread.locator('img').first().getAttribute('src')
    await spread.getByRole('button').first().click()
    const viewer = visitor.page.getByRole('dialog', { name: 'Pictures' })
    await viewer.getByRole('img', { name: 'Second' }).waitFor(); await visitor.page.keyboard.press('ArrowRight'); await viewer.getByRole('img', { name: 'First' }).waitFor()
    await visitor.page.keyboard.press('Escape'); await viewer.waitFor({ state: 'detached' })
    assert.deepEqual(await visitor.overflow(), [])

    // A piece in the trash leaves the page at once. Undo, or restoring it later, puts it back. Its pictures can still be opened until it is deleted for good.
    const onPage = async (there) => { await visitor.page.reload(); await visitor.page.getByRole('article', { name: `${tag} two` }).waitFor(); assert.equal(await spread.count(), there ? 1 : 0) }
    const bin = async (n) => {
      await choose(`More for ${tag} ${n}`, 'Move to trash')
      await page.getByRole('dialog').getByText(n === 'one' ? 'Its 2 pictures stay online until you delete the piece for good' : 'stays online until you delete the piece for good', { exact: false }).waitFor()
      await page.getByRole('dialog').getByRole('button', { name: 'Move to trash' }).click(); await page.getByRole('button', { name: `Edit ${tag} ${n}` }).waitFor({ state: 'detached' }); await toast(`Moved "${tag} ${n}" to the trash`)
    }
    await bin('one'); await onPage(false); assert.equal((await fetch(fileUrl)).status, 200)
    await page.getByRole('button', { name: 'Undo' }).last().click(); await page.getByRole('button', { name: `Edit ${tag} one` }).waitFor(); await onPage(true)
    await bin('one'); await go('/settings?section=trash'); await page.getByRole('button', { name: `Restore ${tag} one` }).click(); await toast(`Restored “${tag} one”`); await onPage(true)

    // Unpublish, then delete the pieces for good: the public copy goes too.
    await go('/portfolio'); await publish.click(); await toast('Page taken down')
    await visitor.page.reload(); await visitor.page.getByRole('heading', { name: 'This portfolio isn’t open right now' }).waitFor()
    assert.equal((await fetch(fileUrl)).status, 200)
    for (const n of ['one', 'two']) {
      await bin(n)
    }
    await go('/settings?section=trash')
    // While its public pictures can't be removed, the piece stays where it can be tried again.
    await page.route('**/storage/v1/object/portfolio', (r) => (r.request().method() === 'DELETE' ? r.fulfill({ status: 500, json: { message: 'no' } }) : r.continue()))
    const forever = async (n) => { await page.getByRole('button', { name: `Delete ${tag} ${n} forever` }).click(); await page.getByRole('button', { name: 'Delete forever', exact: true }).last().click() }
    await forever('one'); await page.getByText('Its public pictures could not be removed', { exact: false }).waitFor(); assert.equal((await fetch(fileUrl)).status, 200)
    await page.unroute('**/storage/v1/object/portfolio')
    // The pictures go but the piece can't: say so, because restoring it now would show gaps.
    await page.route('**/rest/v1/portfolio_pieces*', (r) => (r.request().method() === 'DELETE' ? r.fulfill({ status: 500, json: { message: 'no' } }) : r.continue()))
    await forever('one'); await page.getByText(`The pictures of “${tag} one” are gone, but the piece is still here`, { exact: false }).waitFor(); assert.notEqual((await fetch(fileUrl)).status, 200)
    await page.unroute('**/rest/v1/portfolio_pieces*')
    for (const n of ['one', 'two']) { await forever(n); await page.getByRole('button', { name: `Delete ${tag} ${n} forever` }).waitFor({ state: 'detached' }) }
    assert.notEqual((await fetch(fileUrl)).status, 200)
    assert.deepEqual(await overflow(), [])
    assert.deepEqual([...problems.filter((p) => !/status of 500/.test(p)), ...visitor.problems], [])
  } finally { await visitor?.close(); await s.close(); stop() }
}

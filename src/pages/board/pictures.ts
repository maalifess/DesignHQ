// Drawing a board to a picture file, and opening stored pictures for their colours.
import { loadBitmap, privateUrl, thumbPath } from '@/lib/images'
import { slugify } from '@/lib/format'
import type { BoardItem } from '@/lib/types'
import { around, byOrder, centre, HEAD, headFont, headSize, NOTE, noteFont, wrap } from './model'

/** Opens a stored picture so its pixels can be read. */
export async function openPicture(path: string, small = false): Promise<HTMLImageElement | null> {
  const url = (small ? await privateUrl(thumbPath(path)) : null) ?? (await privateUrl(path))
  if (!url) return null
  try { return await loadBitmap(url) } catch {
    // A copy cached without cross-site headers cannot be read back, so fetch a new one.
    try { return await loadBitmap(await (await fetch(url, { cache: 'reload' })).blob()) } catch { return null }
  }
}
export const loadFonts = () => Promise.all([document.fonts.load(headFont(40)), document.fonts.load(noteFont), document.fonts.load(`600 13px ${NOTE.font}`)]).catch(() => [])

const INK = '#2a1019', SOFT = '#67525c'
function drawItem(c: CanvasRenderingContext2D, i: BoardItem, img: HTMLImageElement | null | undefined) {
  const m = centre(i), { w, h } = i
  c.save(); c.translate(m.x, m.y); c.rotate((i.rotation * Math.PI) / 180); c.translate(-w / 2, -h / 2)
  c.beginPath(); c.rect(0, 0, w, h); if (i.type !== 'text') c.clip()
  if (i.type === 'image') {
    if (img) {
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / k, sh = h / k
      c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h)
    } else { c.fillStyle = '#e1e5eb'; c.fillRect(0, 0, w, h) }
  } else if (i.type === 'colour') {
    c.fillStyle = i.hex ?? '#888888'; c.fillRect(0, 0, w, h)
    const label = Math.min(46, h * 0.42); c.fillStyle = '#ffffff'; c.fillRect(0, h - label, w, label)
    c.textBaseline = 'middle'; c.fillStyle = INK; c.font = `600 13px ${NOTE.font}`; c.fillText(i.name || (i.hex ?? ''), 9, h - label * 0.68)
    if (i.name) { c.fillStyle = SOFT; c.font = `400 12px ${NOTE.font}`; c.fillText((i.hex ?? '').toUpperCase(), 9, h - label * 0.29) }
  } else if (i.type === 'note') {
    c.fillStyle = '#fcefc0'; c.fillRect(0, 0, w, h); c.fillStyle = '#5c4300'; c.font = noteFont; c.textBaseline = 'middle'
    wrap(i.text ?? '', w - NOTE.pad * 2, noteFont).forEach((l, n) => c.fillText(l, NOTE.pad, NOTE.pad + NOTE.line * (n + 0.5)))
  } else {
    const size = headSize(i); c.fillStyle = INK; c.font = headFont(size); c.textBaseline = 'middle'
    ;(i.text ?? '').split('\n').forEach((l, n) => c.fillText(l, 0, size * HEAD.line * (n + 0.5)))
  }
  c.restore()
}
/** Saves the board as a PNG, cropped to what is on it. Returns how many pictures had to be left blank. */
export async function exportBoard(items: BoardItem[], title: string): Promise<number> {
  const box = around(items)
  if (!box) throw new Error('Add something to the board first.')
  const margin = 48, W = box.w + margin * 2, H = box.h + margin * 2
  // Phones refuse very large canvases, so huge boards are drawn a little smaller than 2x.
  const scale = Math.min(2, 8192 / Math.max(W, H), Math.sqrt(4e7 / (W * H)))
  const canvas = document.createElement('canvas'); canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale)
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This board could not be drawn.')
  await loadFonts()
  const paths = [...new Set(items.flatMap((i) => (i.type === 'image' && i.path ? [i.path] : [])))]
  const pics = new Map(await Promise.all(paths.map(async (p) => [p, await openPicture(p)] as const)))
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, canvas.width, canvas.height)
  c.scale(scale, scale); c.translate(margin - box.x, margin - box.y); c.imageSmoothingQuality = 'high'
  for (const i of byOrder(items)) drawItem(c, i, i.path ? pics.get(i.path) : null)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('This board could not be turned into a picture.')
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${slugify(title) || 'mood-board'}.png`
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
  return paths.filter((p) => !pics.get(p)).length
}

// Uploading, showing and tidying up files. Private work lives in the "studio" bucket behind short-lived links.
import { useEffect, useState } from 'react'
import { explain, supabase } from './supabase'
import { toast } from './toast'
import type { Swatch } from './types'

const MAX_SIDE = 2200, THUMB_SIDE = 560
export const thumbPath = (path: string) => path.replace(/\.(\w+)$/, '.thumb.webp')
const hasThumb = (path: string) => /\.(webp|png|jpe?g)$/i.test(path) && !isDirect(path)
const isDirect = (path: string) => /^(https?:|data:|blob:)/.test(path)

export async function loadBitmap(source: Blob | string): Promise<HTMLImageElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    await img.decode()
    return img
  } catch { throw new Error('That image could not be opened. Try a PNG, JPG or WebP file.') }
  finally { if (typeof source !== 'string') setTimeout(() => URL.revokeObjectURL(url), 10_000) }
}
async function scaled(img: HTMLImageElement, max: number, quality: number): Promise<Blob> {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('That image could not be processed.'))), 'image/webp', quality))
}
const ext = (type: string) => ({ 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'application/pdf': 'pdf' })[type] ?? 'bin'

export interface Uploaded { path: string; width: number; height: number; palette: Swatch[] }
/** Shrinks, uploads and makes a thumbnail. Returns null if it failed (the person has already been told). `folder` e.g. 'sketches'. */
export async function uploadImage(file: Blob, folder: string): Promise<Uploaded | null> {
  try {
    if (!file.type.startsWith('image/')) throw new Error('That is not an image. Use a PNG, JPG or WebP file.')
    const img = await loadBitmap(file)
    const [full, thumb] = await Promise.all([scaled(img, MAX_SIDE, 0.88), scaled(img, THUMB_SIDE, 0.8)])
    const path = `${folder}/${crypto.randomUUID()}.${ext(full.type)}`
    const [a, b] = await Promise.all([
      supabase.storage.from('studio').upload(path, full, { contentType: full.type, cacheControl: '31536000' }),
      supabase.storage.from('studio').upload(thumbPath(path), thumb, { contentType: thumb.type, cacheControl: '31536000' }),
    ])
    if (a.error || b.error) { void supabase.storage.from('studio').remove([path, thumbPath(path)]); throw a.error ?? b.error }
    return { path, width: img.naturalWidth, height: img.naturalHeight, palette: extractPalette(img) }
  } catch (e) { toast.error(explain(e)); return null }
}
/** For PDFs. */
export async function uploadFile(file: File, folder: string): Promise<string | null> {
  const path = `${folder}/${crypto.randomUUID()}.${ext(file.type)}`
  const { error } = await supabase.storage.from('studio').upload(path, file, { contentType: file.type })
  if (error) { toast.error(explain(error)); return null }
  return path
}
/** Quietly removes files (and thumbnails). Resolves to whether they are gone; only public files need the caller to care. */
export async function removeFiles(paths: (string | null | undefined)[], bucket: 'studio' | 'portfolio' = 'studio'): Promise<boolean> {
  const list = paths.filter((p): p is string => Boolean(p) && !isDirect(p!)).flatMap((p) => (hasThumb(p) ? [p, thumbPath(p)] : [p]))
  if (!list.length) return true
  try { return !(await supabase.storage.from(bucket).remove(list)).error } catch { return false }
}
/** Copies a file so two items never share one. Use when duplicating. Returns the new path, or null. */
export async function copyFile(path: string, to: 'studio' | 'portfolio' = 'studio'): Promise<string | null> {
  if (isDirect(path)) {
    if (to === 'studio') return path
    const res = await loadBitmap(path).then((i) => scaled(i, MAX_SIDE, 0.88)).then((b) => uploadImage(b, 'temp')).catch(() => { toast.error('That picture is on another website and could not be copied. Upload it instead.'); return null })
    if (!res) return null
    const copied = await copyFile(res.path, 'portfolio')
    void removeFiles([res.path])
    return copied
  }
  const next = path.replace(/[^/]+(\.\w+)$/, `${crypto.randomUUID()}$1`)
  const from = supabase.storage.from('studio')
  const { error } = await from.copy(path, next, { destinationBucket: to })
  if (error) { toast.error(explain(error)); return null }
  if (hasThumb(path)) await from.copy(thumbPath(path), thumbPath(next), { destinationBucket: to })
  return next
}
export const publicUrl = (path: string) => (isDirect(path) ? path : supabase.storage.from('portfolio').getPublicUrl(path).data.publicUrl)

// ── Private links, fetched in batches and reused until close to expiry ───────
const LIFETIME = 6 * 3600
const cache = new Map<string, { url: string | null; until: number }>()
let waiting = new Map<string, ((url: string | null) => void)[]>()
let timer: ReturnType<typeof setTimeout> | undefined
export const forgetLinks = () => cache.clear()

async function flush() {
  const batch = waiting; waiting = new Map(); timer = undefined
  const paths = [...batch.keys()]
  const { data } = await supabase.storage.from('studio').createSignedUrls(paths, LIFETIME).catch(() => ({ data: null }))
  paths.forEach((p, i) => {
    const url = data?.[i]?.signedUrl || null
    if (data) cache.set(p, { url, until: Date.now() + (url ? LIFETIME * 800 : 30_000) })
    batch.get(p)!.forEach((done) => done(url))
  })
}
export function privateUrl(path: string): Promise<string | null> {
  if (isDirect(path)) return Promise.resolve(path)
  const hit = cache.get(path)
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.url)
  return new Promise((done) => {
    waiting.set(path, [...(waiting.get(path) ?? []), done])
    timer ??= setTimeout(flush, 15)
  })
}
/** undefined while loading, null when missing. */
export function useImageUrl(path: string | null | undefined, size: 'thumb' | 'full' = 'full', attempt = 0): string | null | undefined {
  const want = path ? (size === 'thumb' && hasThumb(path) ? thumbPath(path) : path) : null
  const hit = want ? (isDirect(want) ? want : cache.get(want)?.url) : null
  const [state, setState] = useState<{ want: string | null; url: string | null | undefined }>({ want, url: hit ?? undefined })
  useEffect(() => {
    if (!want || !path) return
    let live = true
    if (attempt) { cache.delete(want); cache.delete(path) }
    void privateUrl(want).then((u) => u ?? (want !== path ? privateUrl(path) : null)).then((url) => { if (live) setState({ want, url }) })
    return () => { live = false }
  }, [want, path, attempt])
  if (!want) return null
  return state.want === want ? state.url : (hit ?? undefined)
}

// ── Colour ──────────────────────────────────────────────────────────────────
export const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s)
export function hexToHsl(hex: string): [h: number, s: number, l: number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  if (!d) return [0, 0, l]
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
/** A plain-language name such as "Deep rose". */
export function colourName(hex: string): string {
  if (!isHex(hex)) return 'Colour'
  const [h, s, l] = hexToHsl(hex)
  if (l > 0.96) return 'White'
  if (l < 0.07) return 'Black'
  if (s < 0.1) return l > 0.75 ? 'Pale grey' : l > 0.4 ? 'Grey' : 'Charcoal'
  const names: [number, string][] = [[12, 'red'], [38, 'orange'], [65, 'yellow'], [90, 'lime'], [160, 'green'], [195, 'teal'], [245, 'blue'], [280, 'violet'], [318, 'magenta'], [345, 'rose'], [361, 'red']]
  let n = names.find(([max]) => h < max)![1]
  if (n === 'orange' && l < 0.45) n = 'brown'
  if ((n === 'red' || n === 'rose') && l < 0.3) n = 'wine'
  const tone = l > 0.8 ? 'Pale' : l > 0.62 ? 'Soft' : l < 0.25 ? 'Deep' : s < 0.35 ? 'Muted' : ''
  return tone ? `${tone} ${n}` : n[0].toUpperCase() + n.slice(1)
}
/** The main colours of an image, most common first, skipping near-duplicates. */
export function extractPalette(img: HTMLImageElement, count = 6): Swatch[] {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0, 64, 64)
    const px = ctx.getImageData(0, 0, 64, 64).data
    const bins = new Map<number, [n: number, r: number, g: number, b: number]>()
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue
      const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
      const v = bins.get(k) ?? [0, 0, 0, 0]
      v[0]++; v[1] += px[i]; v[2] += px[i + 1]; v[3] += px[i + 2]; bins.set(k, v)
    }
    const picked: [number, number, number][] = []
    for (const [n, r, g, b] of [...bins.values()].sort((a, z) => z[0] - a[0])) {
      const q: [number, number, number] = [r / n, g / n, b / n]
      if (picked.every((p) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 46)) picked.push(q)
      if (picked.length === count) break
    }
    return picked.map((p) => { const hex = toHex(...p); return { hex, name: colourName(hex) } })
  } catch { return [] }
}

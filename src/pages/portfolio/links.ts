/** The address if it is safe to use in a mailto link, else null. */
export function cleanEmail(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim()
  return s.length <= 254 && /^[a-z0-9.!#$'*+/=^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(s) ? s : null
}
/** Takes "@name", "name" or a profile link and gives back the name. Anything not on Instagram gives null. */
export function instagramHandle(raw: string | null | undefined): string | null {
  let s = (raw ?? '').trim()
  if (/^https?:\/\//i.test(s) || /^([\w-]+\.)*instagram\.com(\/|$)/i.test(s)) {
    try {
      const u = new URL(/^https?:/i.test(s) ? s : `https://${s}`)
      if (!/^(www\.|m\.)?instagram\.com$/i.test(u.hostname)) return null
      s = u.pathname.split('/')[1] ?? ''
    } catch { return null }
  }
  s = s.replace(/^@/, '')
  return /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/i.test(s) ? s : null
}
export const pageUrl = (slug: string) => `${location.origin}/p/${slug}`

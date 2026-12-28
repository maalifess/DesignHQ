import { create } from 'zustand'

/** Keeping the studio on a phone's home screen, where it opens full screen like any other app. */
interface Offer extends Event { prompt: () => Promise<unknown> }
const alone = matchMedia('(display-mode: standalone)')
const opened = () => alone.matches || (navigator as { standalone?: boolean }).standalone === true // the second is how an iPhone says it
export const useInstall = create<{ /** The browser is ready to put it there itself. Never on an iPhone. */ offer: Offer | null; installed: boolean }>(() => ({ offer: null, installed: opened() }))

// Browsers make the offer once, soon after the page loads, so this listens from the very start.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ offer: e as Offer }) })
addEventListener('appinstalled', () => useInstall.setState({ offer: null, installed: true }))
alone.addEventListener('change', () => useInstall.setState({ installed: opened() }))

/** An offer can only be taken up once; the browser makes another if she says no. */
export async function install() {
  const { offer } = useInstall.getState()
  if (!offer) return
  useInstall.setState({ offer: null })
  await offer.prompt().catch(() => {})
}
export const device = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'computer'

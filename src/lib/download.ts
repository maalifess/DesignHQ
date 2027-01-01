// Saving files to the device. The one place that does it, apart from the PDFs, which save themselves.
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // a phone can take its time over a big file
}
/** The byte order mark makes Excel read accents correctly. */
export const downloadCsv = (text: string, name: string) => download(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }), name)
/** Named after its title, without what file names can't hold. */
export const downloadPng = (blob: Blob, title: string) => download(blob, `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Sketch'}.png`)

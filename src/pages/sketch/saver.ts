// Saves a sketch in the background: one save at a time, newest work last, and never forgets a change that failed.
import { createRow, jobs, updateRow, type Insert } from '@/lib/db'
import { removeFiles, uploadImage } from '@/lib/images'
import type { Sketch } from '@/lib/types'
import { docImages, hasWork, type Doc } from './model'

export type SaveStatus = 'idle' | 'waiting' | 'saving' | 'saved' | 'error'
export type Details = Pick<Sketch, 'title' | 'project_id' | 'look_id' | 'garment_type' | 'notes' | 'favourite'>
/** Saves still running after the editor closed. Opening the same sketch waits for them. */
export const inflight = new Map<string, Promise<unknown>>()
/** Sketches whose last save failed. Opening one again finishes that save first, so newer strokes are never replaced by older ones. */
export const unsaved = new Map<string, Saver>()
addEventListener('beforeunload', (e) => { if ([...unsaved.values()].some((s) => s.unsafe)) e.preventDefault() })

export class Saver {
  readonly id: string
  exists: boolean
  status: SaveStatus = 'idle'
  onStatus: (s: SaveStatus) => void = () => {}
  onCreated: () => void = () => {}
  private imagePath: string | null
  private getDoc: () => Doc; private render: () => Promise<Blob | null>; private busy: () => boolean
  private details: Partial<Details> = {}; private docDirty = false; private imageDirty = false
  private timer: ReturnType<typeof setTimeout> | undefined; private firstWait = 0
  private running: Promise<boolean> | null = null; private stopped = false
  private keep = new Set<string>()

  constructor(o: { id: string; exists: boolean; imagePath: string | null; defaults?: Partial<Details>; getDoc: () => Doc; render: () => Promise<Blob | null>; busy: () => boolean }) {
    this.id = o.id; this.exists = o.exists; this.imagePath = o.imagePath; this.getDoc = o.getDoc; this.render = o.render; this.busy = o.busy
    if (o.defaults) this.starting = o.defaults
    // Pictures it was opened with stay even if their layer is deleted, because Undo can bring them back.
    docImages(o.getDoc()).forEach((p) => this.keep.add(p))
  }
  private starting: Partial<Details> = {}
  private touched = false
  /** For a new sketch: values to save with it, that aren't a reason to save by themselves. */
  preset(d: Partial<Details>) { this.starting = { ...this.starting, ...d } }
  get dirty() { return this.docDirty || Object.keys(this.details).length > 0 }
  get unsafe() { return !this.stopped && ((this.dirty && this.worthSaving()) || Boolean(this.running)) }
  private worthSaving() { return this.exists || this.touched || hasWork(this.getDoc()) }
  private set(s: SaveStatus) { if (s !== this.status) { this.status = s; this.onStatus(s) } }

  docChanged() { this.docDirty = this.imageDirty = true; this.schedule(1500) }
  detailsChanged(d: Partial<Details>) { this.details = { ...this.details, ...d }; this.touched = true; this.schedule(700) }
  private schedule(ms: number) {
    if (this.stopped) return
    const now = Date.now()
    if (!this.firstWait) this.firstWait = now
    clearTimeout(this.timer)
    // Someone drawing without a pause still gets saved every ten seconds or so.
    this.timer = setTimeout(() => { if (this.busy()) this.schedule(400); else void this.flush() }, Math.max(0, Math.min(ms, this.firstWait + 10_000 - now)) || 50)
    if (this.worthSaving() && this.status !== 'saving') this.set('waiting')
  }
  /** Saves whatever is waiting. `quick` skips the picture first, for when the tab may be about to go away. */
  flush(quick = false): Promise<boolean> {
    clearTimeout(this.timer); this.firstWait = 0
    if (this.stopped) return Promise.resolve(true)
    if (this.running) return this.running
    if ((!this.dirty && !this.imageDirty) || !this.worthSaving()) { if (this.status === 'waiting') this.set('idle'); return Promise.resolve(true) }
    const run = this.run(quick).finally(() => { this.running = null; if (inflight.get(this.id) === run) inflight.delete(this.id) })
    this.running = run
    inflight.set(this.id, run); jobs.add(run); void run.catch(() => {}).then(() => jobs.delete(run))
    return run
  }
  private async run(quick: boolean): Promise<boolean> {
    this.set('saving')
    while ((this.dirty || this.imageDirty) && !this.stopped) {
      // Strokes first, the preview picture on the next pass: the upload is slow and must not hold them up.
      const doc = this.getDoc(), withDoc = this.docDirty, withImage = this.imageDirty && !quick && !this.dirty, details = this.details
      this.docDirty = false; this.details = {}
      if (withImage) this.imageDirty = false
      docImages(doc).forEach((p) => this.keep.add(p))
      const blob = withImage ? await this.render().catch(() => null) : null
      const up = blob ? await uploadImage(blob, 'sketches') : null
      if (withImage && !up) this.imageDirty = true
      const patch: Insert<'sketches'> = { ...details, ...(withDoc && { document: doc }), ...(up && { image_path: up.path }) }
      const saved = !Object.keys(patch).length || (this.exists ? await updateRow('sketches', this.id, patch) : await createRow('sketches', { id: this.id, title: 'Untitled sketch', ...this.starting, ...patch, document: doc }))
      if (!saved) {
        this.docDirty ||= withDoc; this.imageDirty ||= withImage; this.details = { ...details, ...this.details }
        this.set('error'); unsaved.set(this.id, this)
        this.retry(12_000)
        return false
      }
      unsaved.delete(this.id)
      if (!this.exists) { this.exists = true; this.onCreated() }
      if (up) {
        const old = this.imagePath
        this.imagePath = up.path
        // The first picture of an older sketch lives on as a layer, so it must stay.
        if (old && old !== up.path && !this.keep.has(old)) void removeFiles([old])
      }
      // The strokes are safe; only the preview is behind. Try it again shortly.
      if (withImage && !up && !this.dirty) { this.set('saved'); this.retry(20_000); return true }
      quick = false
    }
    this.set('saved')
    return true
  }
  private retry(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), ms) }
  /** For when the sketch has been put in the trash: nothing more should be written. */
  stop() { this.stopped = true; clearTimeout(this.timer); unsaved.delete(this.id) }
}

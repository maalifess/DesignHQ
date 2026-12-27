import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { updateRow } from '@/lib/db'
import type { Note } from '@/lib/types'

export type NotePatch = Partial<Pick<Note, 'title' | 'look_ref' | 'doc' | 'body'>>
export type SaveState = 'saved' | 'waiting' | 'saving' | 'failed'

// A copy of unsaved typing is kept on this device until the save is confirmed, so closing the tab or losing the connection can't lose it.
const key = (id: string) => `atelier-note:${id}`
const stash = (id: string, patch: NotePatch) => { try { localStorage.setItem(key(id), JSON.stringify({ at: new Date().toISOString(), patch })) } catch { /* private mode or full */ } }
const unstash = (id: string) => { try { localStorage.removeItem(key(id)) } catch { /* same */ } }
/** Typing that never reached the server, if it is newer than the saved note. */
export function readDraft(note: Note): NotePatch | null {
  try {
    const d = JSON.parse(localStorage.getItem(key(note.id)) ?? 'null') as { at: string; patch: NotePatch } | null
    if (!d) return null
    // A draft is cleared once saved, so one still here was lost. The margin allows for a device clock that runs slow.
    if (Date.parse(d.at) + 120_000 > Date.parse(note.updated_at)) return d.patch
    return null
  } catch { return null }
}

/** Saves changes to one note shortly after typing stops, and at once when she leaves. */
export function useAutosave(id: string, initial: NotePatch | null) {
  const dirty = useRef<NotePatch>(initial ?? {})
  const sending = useRef<NotePatch>({})
  const running = useRef<Promise<boolean> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [state, setState] = useState<SaveState>(initial ? 'waiting' : 'saved')
  const hasDirty = () => Object.keys(dirty.current).length > 0

  const send = useCallback(async (): Promise<boolean> => {
    const patch = dirty.current
    dirty.current = {}
    sending.current = patch
    setState('saving')
    stash(id, patch)
    const row = await updateRow('notes', id, patch)
    sending.current = {}
    if (row) {
      if (!hasDirty()) { unstash(id); setState('saved') }
      return true
    }
    dirty.current = { ...patch, ...dirty.current }
    stash(id, dirty.current)
    setState('failed')
    return false
  }, [id])
  // One save at a time: if an older save could fail after a newer one went through, its retry would put the old text back.
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    if (running.current) return running.current.then(() => flush())
    if (!hasDirty()) return Promise.resolve(true)
    return (running.current = send().finally(() => { running.current = null }))
  }, [send])

  const change = useCallback((patch: NotePatch) => {
    dirty.current = { ...dirty.current, ...patch }
    setState('waiting')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 700)
  }, [flush])

  useEffect(() => {
    if (hasDirty()) timer.current = setTimeout(() => void flush(), 700)
    const leave = () => { if (hasDirty()) { stash(id, { ...sending.current, ...dirty.current }); void flush() } }
    const hidden = () => { if (document.visibilityState === 'hidden') leave() }
    addEventListener('pagehide', leave); addEventListener('online', leave); document.addEventListener('visibilitychange', hidden)
    return () => {
      removeEventListener('pagehide', leave); removeEventListener('online', leave); document.removeEventListener('visibilitychange', hidden)
      leave()
    }
  }, [id, flush])

  return useMemo(() => ({ state, change, flush, busy: () => hasDirty() || running.current !== null }), [state, change, flush])
}

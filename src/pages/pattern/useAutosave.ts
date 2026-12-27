import { useCallback, useEffect, useRef, useState } from 'react'
import { queryClient, updateRow } from '@/lib/db'
import type { Tables } from '@/lib/types'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'
type Editable = 'patterns' | 'fit_profiles'
const WAIT = 700
/** Edits whose save failed, kept so they are still there when she comes back to the page. */
const unsent = new Map<string, object>()
addEventListener('beforeunload', (e) => { if (unsent.size) e.preventDefault() })

/**
 * Edits sit in an overlay above the stored row, so a refetch can't replace what she is typing.
 * An edit leaves the overlay only once it is saved and nothing newer has replaced it.
 * `required` is a text field that is never saved blank.
 */
export function useAutosave<T extends Editable>(table: T, row: Tables[T], required: keyof Tables[T] & string) {
  type R = Tables[T]
  const slot = `${table}:${row.id}`
  const [edits, setEdits] = useState<Partial<R>>(() => ({ ...unsent.get(slot) }) as Partial<R>)
  const [state, setState] = useState<SaveState>('idle')
  const overlay = useRef<Partial<R>>(edits), dirty = useRef<Partial<R>>(edits), running = useRef<Promise<boolean> | null>(null), stored = useRef(row), flying = useRef(0), alive = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  stored.current = row
  // An Undo can run after she has left the page; it must build on the latest saved row, not the one last shown here.
  const current = useCallback(() => {
    const base = alive.current ? stored.current : queryClient.getQueryData<R[]>([table])?.find((r) => r.id === stored.current.id) ?? stored.current
    return { ...base, ...overlay.current } as R
  }, [table])

  const send = useCallback(async (): Promise<boolean> => {
    const patch = { ...dirty.current }
    const blank = required in patch && !String(patch[required] ?? '').trim()
    if (blank) delete patch[required]
    const keys = Object.keys(patch) as (keyof R)[]
    if (!keys.length) return !blank
    dirty.current = blank ? ({ [required]: dirty.current[required] } as Partial<R>) : {}
    flying.current++; setState('saving')
    const ok = Boolean(await updateRow(table, stored.current.id, patch as never))
    flying.current--
    if (ok) {
      unsent.delete(slot)
      if (!flying.current) setState(Object.keys(dirty.current).length ? 'saving' : 'saved')
      // Held a moment longer in case an older read is still on its way back.
      setTimeout(() => {
        const next = { ...overlay.current }
        for (const k of keys) if (!(k in dirty.current) && next[k] === patch[k]) delete next[k]
        overlay.current = next; setEdits(next)
      }, 1500)
    } else {
      dirty.current = { ...patch, ...dirty.current }
      unsent.set(slot, dirty.current)
      setState('error')
    }
    return ok
  }, [table, required, slot])
  // One save at a time: if an older save could fail after a newer one went through, its retry would put the old values back.
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    if (running.current) return running.current.then(() => flush())
    return (running.current = send().finally(() => { running.current = null }))
  }, [send])

  const edit = useCallback((change: Partial<R> | ((now: R) => Partial<R>)) => {
    const patch = typeof change === 'function' ? change(current()) : change
    overlay.current = { ...overlay.current, ...patch }; dirty.current = { ...dirty.current, ...patch }
    setEdits(overlay.current); setState('saving')
    clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), WAIT)
  }, [current, flush])
  /** Saves now and says whether it worked. */
  const save = useCallback((patch: Partial<R>) => { edit(patch); return flush() }, [edit, flush])
  /** Put on the wrapper's onBlur: a blank required field goes back to its last saved text, then everything is saved. */
  const settle = useCallback(() => {
    if (required in overlay.current && !String(overlay.current[required] ?? '').trim()) {
      const { [required]: _a, ...rest } = overlay.current, { [required]: _b, ...left } = dirty.current
      overlay.current = rest as Partial<R>; dirty.current = left as Partial<R>; setEdits(overlay.current)
      if (!Object.keys(left).length && !flying.current) setState('saved')
    }
    void flush()
  }, [flush, required])

  useEffect(() => {
    alive.current = true
    const leave = () => void flush()
    if (Object.keys(dirty.current).length) leave()
    const hidden = () => { if (document.visibilityState === 'hidden') leave() }
    const warn = (e: BeforeUnloadEvent) => { if (!Object.keys(dirty.current).length && !flying.current) return; leave(); e.preventDefault() }
    addEventListener('pagehide', leave); addEventListener('online', leave); addEventListener('beforeunload', warn); document.addEventListener('visibilitychange', hidden)
    return () => { removeEventListener('pagehide', leave); removeEventListener('online', leave); removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hidden); leave(); alive.current = false }
  }, [flush])

  return { view: { ...row, ...edits } as R, edit, save, settle, flush, state, current }
}
export type Autosave<T extends Editable> = ReturnType<typeof useAutosave<T>>

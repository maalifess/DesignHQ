import { create } from 'zustand'
import { fadeAway } from './motion'

export interface ToastItem { id: number; kind: 'ok' | 'error' | 'info'; message: string; action?: { label: string; run: () => void } }
interface ToastState { items: ToastItem[]; remove: (id: number) => void }
let next = 1
export const useToasts = create<ToastState>((set) => ({ items: [], remove: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })) }))

function push(kind: ToastItem['kind'], message: string, action?: ToastItem['action']) {
  const id = next++
  useToasts.setState((s) => ({ items: [...s.items.filter((t) => t.message !== message).slice(-2), { id, kind, message, action }] }))
  setTimeout(() => { fadeAway(document.querySelector<HTMLElement>(`[data-toast='${id}']`), 'item'); useToasts.getState().remove(id) }, kind === 'error' ? 8000 : action ? 7000 : 3500)
}
export const toast = {
  ok: (message: string, action?: ToastItem['action']) => push('ok', message, action),
  error: (message: string, action?: ToastItem['action']) => push('error', message, action),
  info: (message: string, action?: ToastItem['action']) => push('info', message, action),
}

import { useEffect, useState } from 'react'
import { create } from 'zustand'

// ---------- hash router ----------
export type Route =
  | { name: 'dashboard' }
  | { name: 'formula'; id: string }
  | { name: 'assemble'; id: string }
  | { name: 'library' }
  | { name: 'compare'; a?: string; b?: string }
  | { name: 'settings' }

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  const parts = path.split('/').filter(Boolean)
  const q = new URLSearchParams(query)
  switch (parts[0]) {
    case 'formula':
      if (parts[1] && parts[2] === 'assemble') return { name: 'assemble', id: parts[1] }
      return parts[1] ? { name: 'formula', id: parts[1] } : { name: 'dashboard' }
    case 'library':
      return { name: 'library' }
    case 'compare':
      return { name: 'compare', a: q.get('a') ?? undefined, b: q.get('b') ?? undefined }
    case 'settings':
      return { name: 'settings' }
    default:
      return { name: 'dashboard' }
  }
}

/** Stable key of a route (also written to `.main[data-route]` so a transition knows when the new view is in). */
export const routeKey = (r: Route) => r.name + ('id' in r ? `:${r.id}` : '')

// where the last press happened: the next view opens as a circle growing from there
let lastPress = { x: 0.5, y: 0.5, abs: false }
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => (lastPress = { x: e.clientX, y: e.clientY, abs: true }), { capture: true, passive: true })
}

type VtDoc = Document & { startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> } }

/**
 * Go to a route. With View Transitions (Chrome, Safari 18+) and effects on, the new view opens as a
 * circle from the pointer; `morph` = an element (a card's name) that flies into the new view's title.
 */
export function navigate(path: string, opts?: { morph?: HTMLElement | null }) {
  const target = path.startsWith('#') ? path : `#${path}`
  if (location.hash === target) return
  const doc = document as VtDoc
  const root = document.documentElement
  const calm = root.classList.contains('no-fx') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!doc.startViewTransition || calm) {
    location.hash = target
    return
  }
  root.style.setProperty('--vt-x', lastPress.abs ? `${lastPress.x}px` : '50%')
  root.style.setProperty('--vt-y', lastPress.abs ? `${lastPress.y}px` : '50%')
  const m = opts?.morph
  if (m) {
    m.style.setProperty('view-transition-name', 'fname')
    root.style.setProperty('--vtn-title', 'fname')
  }
  const want = routeKey(parseHash(target))
  root.classList.add('vt-active')
  const t = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        location.hash = target
        const t0 = performance.now()
        const poll = () => {
          const main = document.querySelector('.main') as HTMLElement | null
          if ((main?.dataset.route === want && main.querySelector('.page')) || performance.now() - t0 > 900) return resolve()
          setTimeout(poll, 12)
        }
        setTimeout(poll, 12)
      })
  )
  const clean = () => {
    root.classList.remove('vt-active')
    m?.style.removeProperty('view-transition-name')
    root.style.removeProperty('--vtn-title')
  }
  t.finished.then(clean, clean)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

// ---------- toasts & confirm dialog ----------
interface Toast {
  id: number
  text: string
}

interface ConfirmReq {
  title: string
  message: string
  confirmLabel: string
  resolve: (ok: boolean) => void
}

interface UiState {
  toasts: Toast[]
  confirmReq: ConfirmReq | null
  toast(text: string): void
  dismiss(id: number): void
  setConfirm(req: ConfirmReq | null): void
}

let toastId = 0

export const useUi = create<UiState>((set) => ({
  toasts: [],
  confirmReq: null,
  toast(text) {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts, { id, text }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200)
  },
  dismiss(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },
  setConfirm(req) {
    set({ confirmReq: req })
  }
}))

export function toast(text: string) {
  useUi.getState().toast(text)
}

export function confirmDialog(title: string, message: string, confirmLabel = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => useUi.getState().setConfirm({ title, message, confirmLabel, resolve }))
}

// ---------- progress (long tasks such as PDF export) ----------
export interface Progress {
  label: string
  value: number | null // 0..1, null = indeterminate
}
export const useProgress = create<{ progress: Progress | null }>(() => ({ progress: null }))
export function setProgress(p: Progress | null) {
  useProgress.setState({ progress: p })
}
/** Run an async task with the progress bar shown; always clears it afterwards. */
export async function withProgress<T>(label: string, task: (step: (value: number | null, label?: string) => void) => Promise<T>): Promise<T> {
  setProgress({ label, value: null })
  try {
    return await task((value, l) => setProgress({ label: l ?? label, value }))
  } finally {
    setProgress(null)
  }
}

// ---------- context menu (right click) ----------
export interface MenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  /** Draw a hairline above this item. */
  sep?: boolean
}
interface MenuReq {
  x: number
  y: number
  items: MenuItem[]
}
export const useContextMenu = create<{ menu: MenuReq | null }>(() => ({ menu: null }))

/** onContextMenu handler: opens the app menu at the cursor instead of the native one. */
export function openContextMenu(e: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }, items: (MenuItem | false | null | undefined)[]) {
  e.preventDefault()
  e.stopPropagation()
  const list = items.filter(Boolean) as MenuItem[]
  if (list.length) useContextMenu.setState({ menu: { x: e.clientX, y: e.clientY, items: list } })
}
export function closeContextMenu() {
  useContextMenu.setState({ menu: null })
}

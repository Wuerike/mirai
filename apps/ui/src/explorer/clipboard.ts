import { useSyncExternalStore } from 'react'
import type { Clip } from './rules'

/** The tree's own Copiar/Recortar: one per window, so a copy in one scope pastes in another. */
let current: Clip | undefined
const listeners = new Set<() => void>()
export const clipboard = {
  get: () => current,
  set(next: Clip | undefined) { current = next; for (const listener of listeners) listener() },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
}
export const useClip = () => useSyncExternalStore(clipboard.subscribe, clipboard.get)

/** The files copied in the system's file manager, or none when the window runs outside the desktop app. */
export const systemFiles = async () => (await window.mirai?.clipboardFiles?.().catch(() => [])) ?? []

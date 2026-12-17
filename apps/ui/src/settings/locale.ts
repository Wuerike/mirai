import {updateSettings} from "./profile"
import { catalogs, resolveLocale, type Locale } from '@mirai/contracts'
import { useSyncExternalStore } from 'react'

const storageKey = 'mirai.locale.v1'
export function locale(): Locale {
  try { return resolveLocale(localStorage.getItem(storageKey) ?? window.mirai?.initialLocale) }
  catch { return 'en' }
}

function subscribe(change: () => void) {
  window.addEventListener('mirai-locale', change)
  window.addEventListener('storage', change)
  return () => {
    window.removeEventListener('mirai-locale', change)
    window.removeEventListener('storage', change)
  }
}

export function setLocale(value: Locale) {
  localStorage.setItem(storageKey, value)
  void updateSettings({"mirai.locale":value})
  document.documentElement.lang = value
  window.dispatchEvent(new Event('mirai-locale'))
  void window.mirai?.setLocale?.(value)
}

export const useLocale = () => useSyncExternalStore<Locale>(subscribe, locale, () => 'en')
export const languageName = (value: Locale) => catalogs[value].name

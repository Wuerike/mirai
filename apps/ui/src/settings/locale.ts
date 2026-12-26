import {updateSettings} from "./profile"
import { catalogs, resolveLocale, type Locale } from '@mirai/contracts'
import { useSyncExternalStore } from 'react'

let current: Locale | undefined
export function locale(): Locale {
  if(current)return current
  try { return resolveLocale(localStorage.getItem('mirai.locale.v1') ?? window.mirai?.initialLocale) }
  catch { return 'en' }
}

function subscribe(change: () => void) {
  window.addEventListener('mirai-locale', change)
  return () => {
    window.removeEventListener('mirai-locale', change)
  }
}

export function applyLocale(value: Locale) {
  if(current===value && document.documentElement.lang===value)return
  current=value
  document.documentElement.lang = value
  window.dispatchEvent(new Event('mirai-locale'))
  void window.mirai?.setLocale?.(value)
}

export function setLocale(value: Locale) {
  applyLocale(value)
  void updateSettings({"mirai.locale":value})
}

export const useLocale = () => useSyncExternalStore<Locale>(subscribe, locale, () => 'en')
export const languageName = (value: Locale) => catalogs[value].name

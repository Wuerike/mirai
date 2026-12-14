import { en } from './en.ts'
import { ptBR } from './pt-BR.ts'
import { interpolate, type Locale } from './messages.ts'

export { interpolate, isErrorCode, resolveLocale, supportedLocales, type ErrorCode, type Locale } from './messages.ts'

export const catalogs = { en, 'pt-BR': ptBR } satisfies Record<Locale, typeof en>
export type TextKey = keyof typeof en.ui

export function translate(language: Locale, key: TextKey, ...values: unknown[]) {
  return interpolate(catalogs[language].ui[key], values)
}

import { enErrors } from './en.ts'
import { ptBRErrors } from './pt-BR.ts'

// The service compares its compiled program with the running daemon.
// Only service messages belong in this registry.
export const errorCatalogs = { en: enErrors, 'pt-BR': ptBRErrors }
export type Locale = keyof typeof errorCatalogs
export type ErrorCode = keyof typeof enErrors
export const supportedLocales = Object.keys(errorCatalogs) as Locale[]

export function resolveLocale(value: unknown): Locale {
  return supportedLocales.find(language => language === value) ?? 'en'
}

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && Object.hasOwn(enErrors, code)
}

export function interpolate(pattern: string, values: readonly unknown[]) {
  return pattern.replace(/\{(\d+)\}/g, (original, index) =>
    index < values.length ? String(values[index]) : original)
}

import { en } from './en.ts'
import { ptBR } from './pt-BR.ts'
import { interpolate, type Locale } from './messages.ts'
import { titleMessages } from './sessionTitles.ts'

export { interpolate, isErrorCode, resolveLocale, supportedLocales, type ErrorCode, type Locale } from './messages.ts'

function withSessionTitles(catalog: typeof en, language: Locale) {
  return { ...catalog, ui: { ...catalog.ui, ...titleMessages[language] } }
}

// Service imports of locale and error types must not pull the UI catalog into the service bundle.
export const catalogs = {
  en: /* @__PURE__ */ withSessionTitles(en, 'en'),
  'pt-BR': /* @__PURE__ */ withSessionTitles(ptBR, 'pt-BR'),
}
export type TextKey = keyof typeof catalogs.en.ui

export function translate(language: Locale, key: TextKey, ...values: unknown[]) {
  return interpolate(catalogs[language].ui[key], values)
}

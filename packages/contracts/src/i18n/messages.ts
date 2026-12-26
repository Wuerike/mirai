import { enErrors } from './en.ts'
import { ptBRErrors } from './pt-BR.ts'

// The service compares its compiled program with the running daemon.
// Only service messages belong in this registry.
// Persisted messages may use the original provider-specific codes.
function withLegacyCodes(messages: typeof enErrors) {
  return {
    ...messages,
    invalidCopilotConversation: interpolate(messages.agentAcpInvalidConversation, ['Copilot']),
    invalidOpencodeConversation: interpolate(messages.agentAcpInvalidConversation, ['OpenCode']),
    opencodeDisconnected: interpolate(messages.agentDisconnected, ['OpenCode']),
    opencodeDoesNotSupportResume: interpolate(messages.agentAcpResumeUnsupported, ['OpenCode']),
  }
}

export const errorCatalogs = { en: withLegacyCodes(enErrors), 'pt-BR': withLegacyCodes(ptBRErrors) }
export type Locale = keyof typeof errorCatalogs
export type ErrorCode = keyof typeof errorCatalogs.en
export const supportedLocales = Object.keys(errorCatalogs) as Locale[]

export function resolveLocale(value: unknown): Locale {
  return supportedLocales.find(language => language === value) ?? 'en'
}

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && Object.hasOwn(errorCatalogs.en, code)
}

export function interpolate(pattern: string, values: readonly unknown[]) {
  return pattern.replace(/\{(\d+)\}/g, (original, index) =>
    index < values.length ? String(values[index]) : original)
}

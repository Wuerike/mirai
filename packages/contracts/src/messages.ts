import { errors } from './errors.ts'

export type Locale = 'en' | 'pt-BR'
export const resolveLocale = (value: unknown): Locale => value === 'pt-BR' ? value : 'en'
export interface Message { code: keyof typeof errors; args: string[] }

export function isMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  return 'code' in value && typeof value.code === 'string' && Object.hasOwn(errors, value.code)
    && 'args' in value && Array.isArray(value.args) && value.args.every(arg => typeof arg === 'string')
}

export function formatMessage(message: Message, locale: Locale) {
  const pattern = errors[message.code][locale === 'pt-BR' ? 1 : 0]
  return pattern.replace(/\{(\d+)\}/g, (match, index) => message.args[index] ?? match)
}

export class ApplicationError extends Error {
  readonly issue: Message
  constructor(issue: Message, locale: Locale = 'pt-BR') {
    super(formatMessage(issue, locale))
    this.issue = issue
  }
}

export function appError(code: Message['code'], ...args: unknown[]) {
  return new ApplicationError({ code, args: args.map(String) })
}

export function errorFields(error: unknown) {
  return { error: error instanceof Error ? error.message : String(error),
    ...(error instanceof ApplicationError && { issue: error.issue }) }
}

export function eventErrorFields(error: unknown) {
  return { text: String(error), ...(error instanceof ApplicationError && {issue:error.issue}) }
}

export function eventErrorText(payload: Record<string,unknown>, locale: Locale) {
  return isMessage(payload.issue) ? formatMessage(payload.issue,locale) : String(payload.text ?? '')
}

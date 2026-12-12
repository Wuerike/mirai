import { errors } from './errors.ts'

export type Locale = 'en' | 'pt-BR'
export const resolveLocale = (value: unknown): Locale => value === 'pt-BR' ? value : 'en'
export interface SimpleMessage { code: keyof typeof errors; args: string[] }

interface Reasons { separator: string; items: SimpleMessage[] }
export interface Message extends SimpleMessage { reasons?: Reasons }

function isSimpleMessage(value: unknown): value is SimpleMessage {
  if (!value || typeof value !== 'object') return false
  return 'code' in value && typeof value.code === 'string' && Object.hasOwn(errors, value.code)
    && 'args' in value && Array.isArray(value.args) && value.args.every(arg => typeof arg === 'string')
}

export function isMessage(value: unknown): value is Message {
  if (!isSimpleMessage(value)) return false
  if (!('reasons' in value)) return true
  const reasons=value.reasons
  return !!reasons && typeof reasons==='object' && 'separator' in reasons && typeof reasons.separator==='string'
    && 'items' in reasons && Array.isArray(reasons.items) && reasons.items.every(isSimpleMessage)
}

function formatSimple(message: SimpleMessage, locale: Locale) {
  const pattern = errors[message.code][locale === 'pt-BR' ? 1 : 0]
  return pattern.replace(/\{(\d+)\}/g, (match, index) => message.args[index] ?? match)
}

export function formatMessage(message: Message, locale: Locale) {
  if (!message.reasons) return formatSimple(message,locale)
  const {items,separator}=message.reasons
  const list=items.map(item=>formatSimple(item,locale)).join(separator)
  return formatSimple({code:message.code,args:[list,...message.args.slice(1)]},locale)
}

/** Older readers still use the Portuguese fallback in the first argument. */
export function blockedError(code:Message['code'],items:SimpleMessage[],separator:string,...args:string[]) {
  const fallback=items.map(item=>formatSimple(item,'pt-BR')).join(separator)
  return new ApplicationError({code,args:[fallback,...args],reasons:{items,separator}})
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

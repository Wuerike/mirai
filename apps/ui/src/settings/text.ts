import type { Locale } from '@mirai/contracts'
import { locale } from './locale'
import { activityText } from './activityText'
import { shellText } from './shellText'

const catalog = {...shellText,...activityText}
/** Only authored messages enter this function. Paths, names and provider text
 * enter as arguments and are inserted literally, even when they match a key. */
export function t(key: keyof typeof catalog, ...values: unknown[]) {
  return translate(locale(),key,...values)
}
export function translate(language:Locale,key:keyof typeof catalog,...values:unknown[]) {
  const pattern = language === 'pt-BR' ? key : catalog[key]
  return pattern.replace(/\{(\d+)\}/g,(original,index)=>index < values.length ? String(values[index]) : original)
}

import { locale } from './locale'
import { shellText } from './shellText'

const catalog = shellText
/** Only authored messages enter this function. Paths, names and provider text
 * enter as arguments and are inserted literally, even when they match a key. */
export function t(key: keyof typeof catalog, ...values: unknown[]) {
  const pattern = locale() === 'pt-BR' ? key : catalog[key]
  return pattern.replace(/\{(\d+)\}/g,(original,index)=>index < values.length ? String(values[index]) : original)
}

import { translate, type TextKey } from '@mirai/contracts'
import { locale } from './locale'

export { translate }

/** Only authored messages enter the catalog. Names and provider text are literal arguments. */
export function t(key: TextKey, ...values: unknown[]) {
  return translate(locale(), key, ...values)
}

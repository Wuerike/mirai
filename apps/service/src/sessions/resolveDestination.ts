import { appError, mentionNameKey } from '@mirai/contracts'
import type { DirectoryDestination } from './directory'

export function resolveDestination<T extends Pick<DirectoryDestination,'title'>>(destinations: T[], name: unknown) {
  if (typeof name !== 'string' || !name.trim()) throw appError('invalidName')
  const key = mentionNameKey(name)
  const candidates = destinations.filter(destination => mentionNameKey(destination.title).includes(key))
  if (candidates.length === 0) return { status: 'missing' as const }
  if (candidates.length > 1) return { status: 'ambiguous' as const, candidates }
  return { status: 'unique' as const, destination: candidates[0] }
}

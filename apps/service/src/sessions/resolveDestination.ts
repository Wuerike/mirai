import { appError } from '@mirai/contracts'
import type { DirectoryDestination } from './directory'

function nameKey(title: string) {
  return title.trim().normalize('NFC').toLowerCase()
}

export function resolveDestination<T extends DirectoryDestination>(destinations: T[], name: unknown) {
  if (typeof name !== 'string' || !name.trim()) throw appError('invalidName')
  const key = nameKey(name)
  const candidates = destinations.filter(destination => nameKey(destination.title) === key)
  if (candidates.length === 0) return { status: 'missing' as const }
  if (candidates.length > 1) return { status: 'ambiguous' as const, candidates }
  return { status: 'unique' as const, destination: candidates[0] }
}

import type { Command, Data } from '@mirai/contracts'
import type { Store } from './storage/database'

export async function dispatch(store: Store, request: Command): Promise<Data> {
  store.checkTarget(request)
  switch (request.action) {
    case 'system.info':
      return { pid: process.pid, environmentId: store.environmentId }
    case 'events.read':
      return { events: store.events(Number(request.payload.after ?? 0)) }
    default:
      throw Error('Comando desconhecido')
  }
}

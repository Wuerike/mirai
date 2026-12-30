import type { DesktopApi, UpdateAction, UpdateSnapshot } from '@mirai/contracts'
import type { IpcMain, IpcMainInvokeEvent, IpcRenderer } from 'electron'
import type { updateController } from './controller.ts'

const commands:UpdateAction[] = ['check','notes','defer','download','cancel','install','retry']

export function registerUpdateIpc(ipc:IpcMain, verified:(event:IpcMainInvokeEvent) => Map<string,() => void>,
  controller?:ReturnType<typeof updateController>) {
  ipc.handle('mirai:updates:snapshot',event => {
    verified(event)
    return controller?.snapshot()
  })
  type Receipt = { action:UpdateAction; offerId?:string; status:'pending'|'applied'|'rejected'; done:Promise<void> }
  const windows = new WeakMap<Map<string,() => void>, Map<string,Receipt>>()
  const valid = (id:unknown) => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
  ipc.handle('mirai:updates:status',(event,id,...extra) => {
    const receipts = windows.get(verified(event))
    if (!controller || !valid(id) || extra.length) throw Error('Invalid update status request')
    return { status:receipts?.get(id)?.status ?? 'unknown', state:controller.snapshot() }
  })
  ipc.handle('mirai:updates:act',(event,action,offerId,id,...extra) => {
    const owner = verified(event)
    if (!controller || !commands.includes(action) || extra.length ||
        (offerId !== undefined && (action === 'check' || typeof offerId !== 'string' || !/^[a-f0-9]{64}$/.test(offerId)))) {
      throw Error('Invalid update request')
    }
    if (id === undefined) return controller.act(action,offerId)
    if (!valid(id) || action === 'check') throw Error('Invalid update operation')
    const receipts = windows.get(owner) ?? new Map<string,Receipt>()
    windows.set(owner,receipts)
    const prior = receipts.get(id)
    if (prior) {
      if (prior.action !== action || prior.offerId !== offerId) throw Error('Conflicting update operation')
      return prior.done
    }
    if (receipts.size >= 128) {
      const first = [...receipts].find(([,entry]) => entry.status !== 'pending')
      if (!first) throw Error('Too many pending updates')
      receipts.delete(first[0])
    }
    const receipt:Receipt = {action,offerId,status:'pending',done:controller.act(action,offerId)}
    receipts.set(id,receipt)
    void receipt.done.then(()=>{receipt.status='applied'},()=>{receipt.status='rejected'})
    return receipt.done
  })
  ipc.handle('mirai:updates:subscribe',(event,id) => {
    const subscriptions = verified(event)
    if (!controller) return
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || subscriptions.has(id)) throw Error('Invalid subscription')
    const publish = (state:UpdateSnapshot) => {
      if (!event.sender.isDestroyed()) event.sender.send('mirai:updates:'+id,state)
    }
    subscriptions.set(id,controller.subscribe(publish))
    try { publish(controller.snapshot()) }
    catch (error) {
      subscriptions.get(id)?.()
      subscriptions.delete(id)
      throw error
    }
  })
  ipc.handle('mirai:updates:unsubscribe',(event,id) => {
    const subscriptions = verified(event)
    subscriptions.get(id)?.()
    subscriptions.delete(id)
  })
}

export function updateApi(ipc:IpcRenderer):NonNullable<DesktopApi['updates']> {
  return {
    snapshot:() => ipc.invoke('mirai:updates:snapshot'),
    act:(action,id,operationId) => ipc.invoke('mirai:updates:act',action,id,operationId),
    status:id => ipc.invoke('mirai:updates:status',id),
    subscribe(receive,onError) {
      let active = true
      const id = crypto.randomUUID()
      const channel = 'mirai:updates:'+id
      let revision = -1
      const listener = (_event:unknown,state:UpdateSnapshot) => {
        if (state.revision <= revision) return
        revision = state.revision
        receive(state)
      }
      ipc.on(channel,listener)
      void ipc.invoke('mirai:updates:subscribe',id).catch(() => {
        ipc.removeListener(channel,listener)
        if (active) onError?.()
      })
      return () => {
        active = false
        ipc.removeListener(channel,listener)
        void ipc.invoke('mirai:updates:unsubscribe',id).catch(() => {})
      }
    },
  }
}

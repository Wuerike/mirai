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
  ipc.handle('mirai:updates:act',(event,action,offerId,...extra) => {
    verified(event)
    if (!controller || !commands.includes(action) || extra.length ||
        (offerId !== undefined && (action === 'check' || typeof offerId !== 'string' || !/^[a-f0-9]{64}$/.test(offerId)))) {
      throw Error('Invalid update request')
    }
    return controller.act(action,offerId)
  })
  ipc.handle('mirai:updates:subscribe',(event,id) => {
    const subscriptions = verified(event)
    if (!controller) return
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || subscriptions.has(id)) throw Error('Invalid subscription')
    const publish = (state:UpdateSnapshot) => {
      if (!event.sender.isDestroyed()) event.sender.send('mirai:updates:'+id,state)
    }
    subscriptions.set(id,controller.subscribe(publish))
    publish(controller.snapshot())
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
    act:(action,id) => ipc.invoke('mirai:updates:act',action,id),
    subscribe(receive) {
      const id = crypto.randomUUID()
      const channel = 'mirai:updates:'+id
      let revision = -1
      const listener = (_event:unknown,state:UpdateSnapshot) => {
        if (state.revision <= revision) return
        revision = state.revision
        receive(state)
      }
      ipc.on(channel,listener)
      void ipc.invoke('mirai:updates:subscribe',id).catch(() => ipc.removeListener(channel,listener))
      return () => {
        ipc.removeListener(channel,listener)
        void ipc.invoke('mirai:updates:unsubscribe',id).catch(() => {})
      }
    },
  }
}

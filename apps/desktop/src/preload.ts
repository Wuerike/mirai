import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { type DesktopApi, parseCommand, type StreamUpdate } from '@mirai/contracts'

const api = {
  initialLocale: process.argv.includes('--mirai-locale=pt-BR') ? 'pt-BR' : 'en',
  request: (request: Parameters<DesktopApi['command']>[0]) => ipcRenderer.invoke('mirai:command', parseCommand(request)).catch(error => {
    throw Error(String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
  }),
  setMenuBindings: (bindings:Record<string,string>) => ipcRenderer.invoke('mirai:menuKeys',bindings),
  ignoreMenuKeys: (ignore:boolean) => ipcRenderer.invoke('mirai:menuFocus',ignore),
  menuBindings: () => ipcRenderer.invoke('mirai:menuBindings'),
  setLocale: (value: 'en'|'pt-BR') => ipcRenderer.invoke('mirai:setLocale',value),
  pickFolders: () => ipcRenderer.invoke('mirai:pickFolders'),
  clipboardFiles: () => ipcRenderer.invoke('mirai:clipboardFiles'),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  subscribe(environmentId:string, after:number, receive:(update:StreamUpdate)=>void) {
    const id = crypto.randomUUID()
    const channel = `mirai:stream:${id}`
    const listener = (_event: unknown, update: StreamUpdate) => receive(update)
    ipcRenderer.on(channel, listener)
    let active = true
    void ipcRenderer.invoke('mirai:subscribe', id, environmentId, after).catch(error => {
      if (active) receive({ environmentId, connected: false, error: String(error), events: [] })
    })
    return () => {
      active = false
      ipcRenderer.removeListener(channel, listener)
      void ipcRenderer.invoke('mirai:unsubscribe', id).catch(() => {})
    }
  },
}
contextBridge.exposeInMainWorld('miraiTransport', api)

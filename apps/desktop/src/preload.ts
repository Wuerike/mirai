import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { type DesktopApi, type Locale, resolveLocale, parseCommand, type StreamUpdate } from '@mirai/contracts'
import { updateApi } from './updates/ipc'

const api = {
  setTitleBarColors: process.platform === 'darwin' ? undefined :
    (background:string, foreground:string, accent:string) => ipcRenderer.invoke('mirai:titleBarColors',background,foreground,accent),
  firstUse:(legacy=false)=>ipcRenderer.invoke("preferences:firstUse",legacy),
  finishFirstUse:(status:"skipped"|"completed")=>ipcRenderer.invoke("preferences:finishFirstUse",status),
  writeDefaultFiles:(settings:string,keys:string)=>ipcRenderer.invoke('preferences:defaults',settings,keys),
  openPreferences:(settings:string,keys:string,initialize=true)=>ipcRenderer.invoke("preferences:open",settings,keys,initialize),
  savePreferenceFile:(doc:string,base:string,next:string)=>ipcRenderer.invoke("preferences:save",doc,base,next),
  savePreferencePair:(base:Record<string,string>,next:Record<string,string>)=>ipcRenderer.invoke('preferences:pair',base,next),
  watchPreferences:(notify:()=>void)=>{ipcRenderer.on("preferences:changed",()=>notify())},
  updates: updateApi(ipcRenderer),
  initialLocale: resolveLocale(process.argv.find(arg => arg.startsWith('--mirai-locale='))?.slice('--mirai-locale='.length)),
  defaultLocale: resolveLocale(process.argv.find(arg => arg.startsWith('--mirai-default-locale='))?.slice('--mirai-default-locale='.length)),
  request: (request: Parameters<DesktopApi['command']>[0]) => ipcRenderer.invoke('mirai:command', parseCommand(request)).catch(error => {
    throw Error(String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
  }),
  setMenuBindings: (bindings:Record<string,string>) => ipcRenderer.invoke('mirai:menuKeys',bindings),
  ignoreMenuKeys: (ignore:boolean) => ipcRenderer.invoke('mirai:menuFocus',ignore),
  menuBindings: () => ipcRenderer.invoke('mirai:menuBindings'),
  runMenuCommand:(role:string)=>ipcRenderer.invoke('mirai:runMenuCommand',role),
  setLocale: (value: Locale) => ipcRenderer.invoke('mirai:setLocale',value),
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

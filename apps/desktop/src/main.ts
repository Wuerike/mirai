import { appError } from "@mirai/contracts"
import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseClipboardFiles } from './clipboardFiles'
import { desktopEnvironments } from './environments'
import { assertSender, Gateway, windowOptions } from './gateway'
import { desktopLocale,menuBindings } from './menu'
import { pickFolders } from './folders'

const ui = join(__dirname, '../ui/index.html')
const origin = pathToFileURL(ui).href
const sandbox = pathToFileURL(join(__dirname, '../ui/sandbox.html')).href
const windows = new Map<number, Map<string, () => void>>()
let language:ReturnType<typeof desktopLocale>
let quitting = false
app.on('before-quit', () => { quitting = true })

function verified(event: IpcMainInvokeEvent) {
  const subscriptions = windows.get(event.sender.id)
  if (!subscriptions) throw appError('unknownWindow')
  assertSender(event.senderFrame, event.sender.mainFrame, origin)
  return subscriptions
}
function openWindow() {
  const window = new BrowserWindow(windowOptions(join(__dirname, 'preload.cjs'), language.value))
  // No menu bar; the menu stays behind it for its shortcuts (zoom, reload, developer tools).
  window.setMenuBarVisibility(false)
  const contents = window.webContents
  let readyToClose=false, flushing=false
  window.on('close',event=>{
    if(readyToClose || contents.isDestroyed() || contents.isCrashed() || contents.getURL()!==origin) return
    event.preventDefault()
    if(flushing)return
    flushing=true
    void contents.executeJavaScript('window.miraiFlushEdits?.()').then(()=>{
      readyToClose=true
      if (quitting) app.quit()
      else window.close()
    }).catch(error=>{
      quitting=false
      dialog.showErrorBox(language.value==='en'?'Could not save the draft':'Não foi possível guardar o rascunho',String(error))
    }).finally(()=>{flushing=false})
  })
  const id = contents.id
  const subscriptions = new Map<string, () => void>()
  windows.set(id, subscriptions)
  const clear = () => {
    for (const stop of subscriptions.values()) stop()
    subscriptions.clear()
  }
  contents.on('did-start-navigation', (details) => { if (details.isMainFrame && !details.isSameDocument) clear() })
  contents.on('will-navigate', (event) => { if (event.url !== origin) event.preventDefault() })
  // The HTML preview frame loads sandbox.html and stays there: no link, location or refresh takes it elsewhere.
  contents.on('will-frame-navigate', (event) => { if (!event.isMainFrame && event.url !== sandbox) event.preventDefault() })
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.once('destroyed', () => { clear(); windows.delete(id) })
  void window.loadFile(ui)
}

app.whenReady().then(async () => {
  language=desktopLocale(app.getPath('userData'))
  // Mirai's pages are files and talk to the service over IPC: no frame reaches the network, and frames get no permission.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, respond) => respond({ cancel: details.webContentsId !== undefined }))
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, respond, details) => respond(details.isMainFrame))
  session.defaultSession.setPermissionCheckHandler((_contents, _permission, _origin, details) => details.isMainFrame)
  const program = app.isPackaged ? join(process.resourcesPath, 'service', 'main.cjs') : join(__dirname, '../service/main.cjs')
  const runtime = app.isPackaged
    ? join(process.resourcesPath, 'runtimes', `linux-${process.arch}`, 'bin', 'node')
    : 'node'
  const gateway = new Gateway(desktopEnvironments({userData:app.getPath('userData'),program,runtime,
    confirmRestart:async ()=>{
      const {response}=await dialog.showMessageBox({
        type:'question',title:language.value==='en'?'Mirai update':'Atualização do Mirai',
        message:language.value==='en'?'Restart the service to apply the update?':'Reiniciar o serviço para aplicar a atualização?',
        detail:language.value==='en'?'Running terminals and agent turns in this environment may be interrupted. Saved activities and conversations will be preserved.':'Terminais e turnos de agentes em execução neste ambiente podem ser interrompidos. As atividades e conversas salvas serão preservadas.',
        buttons:language.value==='en'?['Not now','Restart service']:['Agora não','Reiniciar serviço'],defaultId:0,cancelId:0,
      })
      return response===1
    }}))
  ipcMain.handle('mirai:command', (event, request) => { verified(event); return gateway.commandResult(request) })
  ipcMain.handle('mirai:menuKeys',(event,value)=>{verified(event);language.keys(value)})
  ipcMain.handle('mirai:menuFocus',(event,value)=>{verified(event);event.sender.setIgnoreMenuShortcuts(value===true)})
  ipcMain.handle('mirai:menuBindings',event=>{verified(event);return menuBindings()})
  ipcMain.handle('mirai:setLocale',(event,value)=>{ verified(event);language.set(value) })
  ipcMain.handle('mirai:pickFolders', event => {
    verified(event)
    const owner = BrowserWindow.fromWebContents(event.sender)
    if (!owner) throw appError('unknownWindow')
    return pickFolders(owner, language.value)
  })
  ipcMain.handle('mirai:clipboardFiles', async event => {
    verified(event)
    // PLATFORM(linux): GNOME's file manager puts `x-special/gnome-copied-files`; KDE and others put `text/uri-list`.
    // Windows: the `CF_HDROP` format (`FileNameW`). macOS: `public.file-url` (NSFilenamesPboardType).
    // A platform format with no MIME mapping comes as `electron application/osclipboard;format="<name>"`.
    const items = await clipboard.read().catch(() => [])
    const read = async (format: string) => {
      for (const item of items) {
        const type = item.types.find(t => t === format || t === `electron application/osclipboard;format="${format}"`)
        if (type) return (await item.getType(type) as Blob).text()
      }
      return ''
    }
    return parseClipboardFiles(await read('x-special/gnome-copied-files'), await read('text/uri-list'))
  })
  ipcMain.handle('mirai:subscribe', (event, id, env, after) => {
    const subscriptions = verified(event)
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || subscriptions.has(id)) throw appError('invalidSubscription')
    const stop = gateway.subscribe(env, after, update => { if (!event.sender.isDestroyed()) event.sender.send(`mirai:stream:${id}`, update) })
    subscriptions.set(id, stop)
  })
  ipcMain.handle('mirai:unsubscribe', (event, id) => {
    const subscriptions = verified(event)
    subscriptions.get(id)?.()
    subscriptions.delete(id)
  })
  app.on('window-all-closed', () => gateway.dispose())
  app.once('will-quit', () => gateway.dispose())
  openWindow()
})
app.on('window-all-closed', () => app.quit())

import { isOfficialTheme } from '../../../packages/contracts/src/themes'
import {confirmWindowClose} from './closeWindow'
import { windowsAppId, windowsNotificationIdentity } from './windowsIcon'
import { iconPath, updateWindowIcon } from './windowIcon'
import {PreferenceExports} from './preferenceExports'
import {Preferences} from "./preferences"
import { ApplicationError, appError, translate } from "@mirai/contracts"
import { app, BrowserWindow, clipboard, dialog, ipcMain, powerMonitor, session, shell, type IpcMainInvokeEvent } from 'electron'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { pathToFileURL } from 'node:url'
import { readClipboardFiles } from './clipboardFiles'
import { desktopEnvironments } from './environments'
import { assertSender, focusWindow, Gateway, windowOptions } from './gateway'
import { desktopLocale,menuBindings,runMenuCommand } from './menu'
import { pickFolders } from './folders'
import { registerUpdateIpc } from './updates/ipc'
import { packagedSource } from './updates/configuration'
import { desktopUpdates, launchHelper, ProfileInUse } from './updates/desktop'

const ui = join(__dirname, '../ui/index.html')
const origin = pathToFileURL(ui).href
const sandbox = pathToFileURL(join(__dirname, '../ui/sandbox.html')).href
const windows = new Map<number, Map<string, () => void>>()
let language:ReturnType<typeof desktopLocale>
let preferences:Preferences
let quitting = false
let prepared = false
let updates:Awaited<ReturnType<typeof desktopUpdates>>|undefined
// Select the development profile before Electron creates the default session.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const profile = join(app.getPath('appData'), 'Mirai Development')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
}
if (process.platform === 'linux') app.setDesktopName('dev.mirai.desktop')
// Keep electron . separate from the installed shortcut and its taskbar icon.
if (process.platform === 'win32') app.setAppUserModelId(windowsAppId)
const updateNotificationIcon = process.platform === 'win32' ? windowsNotificationIdentity(windowsAppId) : undefined
app.on('before-quit', event => {
  if (!prepared && updates?.controller.snapshot().preparing) return event.preventDefault()
  quitting = true
})

function verified(event: IpcMainInvokeEvent) {
  const subscriptions = windows.get(event.sender.id)
  if (!subscriptions) throw appError('unknownWindow')
  assertSender(event.senderFrame, event.sender.mainFrame, origin)
  return subscriptions
}
const waitingForIcon = new WeakSet<BrowserWindow>()
function openWindow() {
  const window = new BrowserWindow({
    ...windowOptions(join(__dirname, 'preload.cjs'), language.value, language.defaultLocale),
    icon: iconPath,
    show: process.platform !== 'win32',
  })
  // Let Explorer see the profile icon when it first groups the window. Never
  // leave the app hidden if the renderer fails before loading preferences.
  if (process.platform === 'win32') {
    const fallback = setTimeout(() => window.show(), 3000)
    waitingForIcon.add(window)
    window.once('show', () => { waitingForIcon.delete(window); clearTimeout(fallback) })
    window.once('closed', () => clearTimeout(fallback))
  }
  // Keep the application menu hidden while preserving its keyboard shortcuts.
  window.setMenuBarVisibility(false)
  const contents = window.webContents
  let readyToClose=false, flushing=false
  window.on('close',event=>{
    if (prepared) return
    if (updates?.controller.snapshot().preparing) return event.preventDefault()
    if(readyToClose || contents.isDestroyed() || contents.isCrashed() || contents.getURL()!==origin) return
    event.preventDefault()
    if(flushing)return
    flushing=true
    void confirmWindowClose(window,dialog,clipboard,language.value,()=>preferences.drain()).then(confirmed=>{
      if(!confirmed || window.isDestroyed() || contents.getURL()!==origin || updates?.controller.snapshot().preparing){
        quitting=false
        return
      }
      readyToClose=true
      if (quitting) app.quit()
      else window.close()
    }).catch(()=>{
      readyToClose=false
      quitting=false
      if(!window.isDestroyed())dialog.showErrorBox(translate(language.value,'closeBlocked'),translate(language.value,'closeWindowHint'))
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
  return window.loadFile(ui).then(() => contents.executeJavaScript('document.readyState'))
}

app.whenReady().then(async () => {
  const profile = app.getPath('userData')
  const id = app.commandLine.getSwitchValue('mirai-update') || undefined
  // Mirai's pages are files and talk to the service over IPC: no frame reaches the network, and frames get no permission.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, respond) => respond({ cancel: details.webContentsId !== undefined }))
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, respond, details) => respond(details.isMainFrame))
  session.defaultSession.setPermissionCheckHandler((_contents, _permission, _origin, details) => details.isMainFrame)
  const program = app.isPackaged ? join(process.resourcesPath, 'service', 'main.cjs') : join(__dirname, '../service/main.cjs')
  const runtime = app.isPackaged
    ? join(process.resourcesPath, 'runtimes', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
    : 'node'
  const gateway = new Gateway(desktopEnvironments({userData:profile,program,runtime,
    confirmRestart:id ? undefined : async ()=>{
      const {response}=await dialog.showMessageBox({
        type:'question',title:translate(language.value, 'updateTitle'),
        message:translate(language.value, 'updatePrompt'),
        detail:translate(language.value, 'updateDetail'),
        buttons:[translate(language.value, 'deferUpdate'), translate(language.value, 'restartService')],defaultId:0,cancelId:0,
      })
      return response===1
    }}))
  if (app.isPackaged) {
    try {
      setDefaultCACertificates([...getCACertificates('default'), ...getCACertificates('system')])
    } catch {
      console.warn('Could not load system certificates for updates')
    }
    try {
      updates = await desktopUpdates({
        profile,program,gateway,id,origin,executable:process.execPath,
        source:() => packagedSource(JSON.parse(readFileSync(join(__dirname,'update.json'),'utf8')),
          {version:app.getVersion(),platform:process.platform,arch:process.arch}),
        windows:() => BrowserWindow.getAllWindows(),
        openNotes:url => shell.openExternal(url),
        launch:session => launchHelper(session,{desktop:__dirname,runtime,locale:language.value}),
        quit() { prepared = true; app.quit() },
      })
    } catch (error) {
      if (id || error instanceof ProfileInUse) {
        app.quit()
        return
      }
      console.warn('Update configuration or cache unavailable')
    }
  }
  if (updates) {
    const { controller,dispose } = updates
    powerMonitor.on('resume',controller.resume)
    app.once('will-quit',() => {
      powerMonitor.removeListener('resume',controller.resume)
      dispose()
    })
  }
  language=desktopLocale(profile)
  preferences=new Preferences(profile,()=>{for(const win of BrowserWindow.getAllWindows())win.webContents.send("preferences:changed")})
  app.once("will-quit",()=>preferences.close())
  const exportsByWindow=new WeakMap<Electron.WebContents,PreferenceExports>()
  function exportsFor(event:IpcMainInvokeEvent){
    verified(event)
    const sender=event.sender
    const existing=exportsByWindow.get(sender)
    if(existing)return existing
    const manager=new PreferenceExports(profile,async defaultPath=>{
      const owner=BrowserWindow.fromWebContents(sender)
      if(!owner)throw appError('unknownWindow')
      const result=await dialog.showSaveDialog(owner,{defaultPath,filters:[{name:'JSON',extensions:['json','jsonc']}],
        properties:['showOverwriteConfirmation','createDirectory']})
      return result.canceled?undefined:result.filePath
    })
    exportsByWindow.set(sender,manager)
    return manager
  }
  ipcMain.handle('preferences:export',(event,doc,text,id)=>exportsFor(event).save(doc,text,id))
  ipcMain.handle('preferences:exportStatus',(event,id)=>exportsFor(event).status(id))
  ipcMain.handle('preferences:defaults',(event,settings,keys)=>{verified(event);return preferences.writeDefaults(settings,keys)})
  ipcMain.handle("preferences:firstUse",(event,legacy)=>{verified(event);return preferences.firstUse(legacy===true)})
  ipcMain.handle("preferences:finishFirstUse",(event,status)=>{verified(event);return preferences.finishFirstUse(status)})
  ipcMain.handle("preferences:open",(event,settings,keys,initialize)=>{verified(event);return preferences.open(settings,keys,initialize)})
  ipcMain.handle("preferences:save",(event,doc,base,next)=>{verified(event);return preferences.save(doc,base,next)})
  ipcMain.handle("preferences:pair",(event,base,next,strict)=>{verified(event);return preferences.savePair(base,next,strict===true)})
  registerUpdateIpc(ipcMain,verified,updates?.controller)
  ipcMain.handle('mirai:focusWindow', event => {
    verified(event)
    focusWindow(BrowserWindow.fromWebContents(event.sender))
  })
  ipcMain.handle('mirai:titleBarColors', (event, color, symbolColor, theme) => {
    verified(event)
    if (!isOfficialTheme(theme) || ![color, symbolColor].every(value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value))) return
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    if (process.platform !== 'darwin') window.setTitleBarOverlay({ color, symbolColor })
    const image = updateWindowIcon(window, theme)
    if (waitingForIcon.has(window)) window.show()
    if (image) return updateNotificationIcon?.(image)
  })
  ipcMain.handle('mirai:command', (event, request) => { verified(event); return gateway.commandResult(request, language.value) })
  ipcMain.handle('mirai:menuKeys',(event,value)=>{verified(event);language.keys(value)})
  ipcMain.handle('mirai:menuFocus',(event,value)=>{verified(event);event.sender.setIgnoreMenuShortcuts(value===true)})
  ipcMain.handle('mirai:menuBindings',event=>{verified(event);return menuBindings()})
  ipcMain.handle('mirai:runMenuCommand',(event,role)=>{verified(event);runMenuCommand(role,event.sender)})
  ipcMain.handle('mirai:setLocale',(event,value)=>{ verified(event);language.set(value) })
  ipcMain.handle('mirai:pickFolders', async event => {
    verified(event)
    const owner = BrowserWindow.fromWebContents(event.sender)
    if (!owner) return appError('unknownWindow').issue
    try { return await pickFolders(owner, language.value) }
    catch (error) {
      return error instanceof ApplicationError ? error.issue : appError('invalidFolders').issue
    }
  })
  ipcMain.handle('mirai:clipboardFiles', async event => {
    verified(event)
    return readClipboardFiles(()=>clipboard.read())
  })
  ipcMain.handle('mirai:subscribe', (event, id, env, after) => {
    try {
      const subscriptions = verified(event)
      if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || subscriptions.has(id)) throw appError('invalidSubscription')
      const stop = gateway.subscribe(env, after, update => { if (!event.sender.isDestroyed()) event.sender.send(`mirai:stream:${id}`, update) })
      subscriptions.set(id, stop)
    } catch(error) {
      // Electron discards custom Error fields at the IPC boundary.
      return error instanceof ApplicationError ? error.issue : appError('invalidSubscription').issue
    }
  })
  ipcMain.handle('mirai:unsubscribe', (event, id) => {
    const subscriptions = verified(event)
    subscriptions.get(id)?.()
    subscriptions.delete(id)
  })
  app.on('window-all-closed', () => gateway.dispose())
  app.once('will-quit', () => gateway.dispose())
  await openWindow()
  await updates?.opened()
})
app.on('window-all-closed', () => app.quit())

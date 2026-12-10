import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { connectService, LineClient } from '../../service/src/client'
import { discoverWsl } from './wslBridge'
import { assertSender, Gateway, windowOptions } from './gateway'

const ui = join(__dirname, '../ui/index.html')
const origin = pathToFileURL(ui).href
const windows = new Map<number, Map<string, () => void>>()

function verified(event: IpcMainInvokeEvent) {
  const subscriptions = windows.get(event.sender.id)
  if (!subscriptions) throw Error('Janela desconhecida')
  assertSender(event.senderFrame, event.sender.mainFrame, origin)
  return subscriptions
}
function openWindow() {
  const window = new BrowserWindow(windowOptions(join(__dirname, 'preload.cjs')))
  const contents = window.webContents
  const id = contents.id
  const subscriptions = new Map<string, () => void>()
  windows.set(id, subscriptions)
  const clear = () => {
    for (const stop of subscriptions.values()) stop()
    subscriptions.clear()
  }
  contents.on('did-start-navigation', (details) => { if (details.isMainFrame && !details.isSameDocument) clear() })
  contents.on('will-navigate', (event) => { if (event.url !== origin) event.preventDefault() })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.once('destroyed', () => { clear(); windows.delete(id) })
  void window.loadFile(ui)
}

app.whenReady().then(async () => {
  const environmentId = `native:${process.platform}`
  const program = app.isPackaged ? join(process.resourcesPath, 'service', 'main.cjs') : join(__dirname, '../service/main.cjs')
  const runtime = app.isPackaged
    ? join(process.resourcesPath, 'runtimes', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
    : 'node'
  const wsl = process.platform === 'win32' ? await discoverWsl({
    program, runtime: app.isPackaged ? join(process.resourcesPath, 'runtimes', `linux-${process.arch}`, 'bin', 'node') : 'node',
  }) : []
  const gateway = new Gateway([{ id: environmentId, label: process.platform, connect: async () => {
    const socket = await connectService({ environmentId, dataDir: join(app.getPath('userData'), 'service', process.platform), program, runtime })
    return new LineClient(socket, socket)
  } }, ...wsl])
  ipcMain.handle('mirai:command', (event, request) => { verified(event); return gateway.request(request) })
  ipcMain.handle('mirai:subscribe', (event, id, env, after) => {
    const subscriptions = verified(event)
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || subscriptions.has(id)) throw Error('Assinatura inválida')
    const stop = gateway.subscribe(env, after, update => { if (!event.sender.isDestroyed()) event.sender.send(`mirai:stream:${id}`, update) })
    subscriptions.set(id, stop)
  })
  ipcMain.handle('mirai:unsubscribe', (event, id) => {
    const subscriptions = verified(event)
    subscriptions.get(id)?.()
    subscriptions.delete(id)
  })
  app.once('before-quit', () => gateway.dispose())
  openWindow()
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { desktopEnvironments } from './environments'
import { assertSender, Gateway, windowOptions } from './gateway'

const ui = join(__dirname, '../ui/index.html')
const origin = pathToFileURL(ui).href
const windows = new Map<number, Map<string, () => void>>()
let quitting = false
app.on('before-quit', () => { quitting = true })

function verified(event: IpcMainInvokeEvent) {
  const subscriptions = windows.get(event.sender.id)
  if (!subscriptions) throw Error('Janela desconhecida')
  assertSender(event.senderFrame, event.sender.mainFrame, origin)
  return subscriptions
}
function openWindow() {
  const window = new BrowserWindow(windowOptions(join(__dirname, 'preload.cjs')))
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
      dialog.showErrorBox('Não foi possível guardar o rascunho',String(error))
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
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.once('destroyed', () => { clear(); windows.delete(id) })
  void window.loadFile(ui)
}

app.whenReady().then(async () => {
  const program = app.isPackaged ? join(process.resourcesPath, 'service', 'main.cjs') : join(__dirname, '../service/main.cjs')
  const runtime = app.isPackaged
    ? join(process.resourcesPath, 'runtimes', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
    : 'node'
  const gateway = new Gateway(await desktopEnvironments({platform:process.platform,userData:app.getPath('userData'),program,runtime,
    confirmRestart:async label=>{
      const {response}=await dialog.showMessageBox({
        type:'question',title:'Atualização do Mirai',message:'Reiniciar o serviço de '+label+' para aplicar a atualização?',
        detail:'Terminais e turnos de agentes em execução neste ambiente podem ser interrompidos. As atividades e conversas salvas serão preservadas.',
        buttons:['Agora não','Reiniciar serviço'],defaultId:0,cancelId:0,
      })
      return response===1
    },
    wslProgram:program,wslRuntime:app.isPackaged ? join(process.resourcesPath,'runtimes',`linux-${process.arch}`,'bin','node') : 'node'}))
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
  app.on('window-all-closed', () => gateway.dispose())
  app.once('will-quit', () => gateway.dispose())
  openWindow()
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

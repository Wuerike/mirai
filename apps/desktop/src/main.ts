import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

function openWindow() {
  const window = new BrowserWindow({ width: 1280, height: 840, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } })
  void window.loadFile(join(__dirname, '../ui/index.html'))
}
app.whenReady().then(openWindow)
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) openWindow() })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

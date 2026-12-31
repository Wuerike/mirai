import { app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { defaultTheme, iconFolder, type Theme } from '../../../packages/contracts/src/themes'
import { updateWindowsIcon } from './windowsIcon'

const directory = join(__dirname, 'icons')
export const iconPath = join(directory, iconFolder(defaultTheme), 'mirai.png')
const applied = new WeakMap<BrowserWindow, Theme>()

export function updateWindowIcon(window: BrowserWindow, theme: Theme, icons = directory) {
  if (applied.get(window) === theme) return
  const folder = join(icons, iconFolder(theme))
  const image = join(folder, 'mirai.png')
  if (process.platform === 'darwin') app.dock?.setIcon(image)
  else window.setIcon(image)
  if (process.platform === 'win32') updateWindowsIcon(window, join(folder, 'mirai.ico'), icons)
  applied.set(window, theme)
  return image
}

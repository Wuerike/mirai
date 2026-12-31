import { app, shell, type BrowserWindow } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'
import { iconFolder, officialThemes } from '../../../packages/contracts/src/themes'

const installedId = 'dev.mirai.desktop'
export const windowsAppId = app.isPackaged ? installedId : `${installedId}.development`

// Windows resolves toast headers by AppUserModelID, independently of the window icon.
export function windowsNotificationIdentity(appId: string) {
  const key = `HKCU\\Software\\Classes\\AppUserModelId\\${appId}`
  const reg = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe')
  const run = promisify(execFile)
  const set = (name: string, value: string) => run(reg, ['add', key, '/v', name, '/d', value, '/f'],
    {windowsHide:true, timeout:3000})
  let applied: string | undefined
  let pending = Promise.resolve()
  return (image: string) => {
    // All windows share one sender. Keep rapid theme changes in order.
    pending = pending.then(async () => {
      if (applied === image) return
      if (!applied) await set('DisplayName', 'Mirai')
      await set('IconUri', image)
      applied = image
    }).catch(() => {
      console.warn('Could not update the Windows notification identity for Mirai')
    })
    return pending
  }
}

function updateShortcut(path: string, icon: string, directory: string) {
  if (!existsSync(path)) return
  const link = shell.readShortcutLink(path)
  if (link.args || relative(process.execPath, link.target)) return
  if (link.appUserModelId && link.appUserModelId !== installedId) return
  if (link.iconIndex || (link.icon && !relative(icon, link.icon))) return
  // Only replace the executable icon or an icon shipped with this installation.
  if (link.icon && relative(process.execPath, link.icon)) {
    const previous = relative(directory, link.icon)
    if (!officialThemes.some(theme => previous === join(iconFolder(theme), 'mirai.ico'))) return
  }
  if (!shell.writeShortcutLink(path, 'update', {target: link.target, icon, iconIndex: 0})) {
    throw Error('Could not update Mirai shortcut')
  }
}

export function updateWindowsIcon(window: BrowserWindow, icon: string, directory: string) {
  window.setAppDetails({
    appId: windowsAppId, appIconPath: icon, appIconIndex: 0,
    relaunchCommand: app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`,
    relaunchDisplayName: 'Mirai',
  })
  if (!app.isPackaged) return
  // The updater passes --user-data-dir even when reopening the default profile.
  const appData = app.getPath('appData')
  if (relative(join(appData, app.getName()), app.getPath('userData'))) return
  const microsoft = join(appData, 'Microsoft')
  for (const path of [
    join(microsoft, 'Windows', 'Start Menu', 'Programs', 'Mirai.lnk'),
    join(microsoft, 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar', 'Mirai.lnk'),
  ]) {
    try {
      updateShortcut(path, icon, directory)
    } catch {
      console.warn('Could not refresh a Mirai shortcut')
    }
  }
}

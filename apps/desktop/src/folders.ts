import { appError, ApplicationError, translate, type Locale } from "@mirai/contracts"
import { portalFolders } from './linuxFolders'
import { execFile } from 'node:child_process'
import { dialog, type BrowserWindow } from 'electron'

export async function pickFolders(owner: BrowserWindow, locale: Locale): Promise<string[]> {
  const title = translate(locale, 'selectGitClones')
  if (process.platform !== 'linux') {
    const selection = await dialog.showOpenDialog(owner, { title, properties: ['openDirectory', 'multiSelections'] })
    return selection.filePaths
  }
  try {
    return await portalFolders(title)
  } catch {
    // Older portals and desktops without PyGObject still support multi-selection via Zenity.
  }
  return new Promise((resolve, reject) => {
    execFile('zenity', ['--file-selection', '--directory', '--multiple', '--separator=\n', `--title=${title}`],
      {encoding: 'utf8'}, (error, stdout) => {
        if (!error) return resolve(String(stdout).split('\n').filter(Boolean))
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return reject(new ApplicationError(appError('installZenityToSelectFolders').issue,locale))
        if (error.code === 1) return resolve([])
        reject(error)
      })
  })
}

import { appError, ApplicationError, type Locale } from "@mirai/contracts"
import { execFile } from 'node:child_process'
import { dialog, type BrowserWindow } from 'electron'

export async function pickFolders(owner: BrowserWindow, locale: Locale): Promise<string[]> {
  const title = locale === 'en' ? 'Select Git clones' : 'Selecionar clones Git'
  if (process.platform !== 'linux') {
    const selection = await dialog.showOpenDialog(owner, { title, properties: ['openDirectory', 'multiSelections'] })
    return selection.filePaths
  }
  // Zenity supports selecting multiple directories in the Linux folder chooser.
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

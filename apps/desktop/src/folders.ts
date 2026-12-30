import { translate, type Locale } from "@mirai/contracts"
import { linuxFolders } from './linuxFolders'
import { dialog, type BrowserWindow } from 'electron'

export async function pickFolders(owner: BrowserWindow, locale: Locale): Promise<string[]> {
  const title = translate(locale, 'selectGitClones')
  if (process.platform !== 'linux') {
    const selection = await dialog.showOpenDialog(owner, { title, properties: ['openDirectory', 'multiSelections'] })
    return selection.canceled ? [] : selection.filePaths
  }
  return linuxFolders(title)
}

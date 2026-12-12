import { appError, ApplicationError, type Locale } from "@mirai/contracts"
import { execFile } from 'node:child_process'

export function pickFolders(run = execFile, locale:Locale='en'): Promise<string[]> {
  return new Promise((resolve, reject) => {
    run('zenity', ['--file-selection', '--directory', '--multiple', '--separator=\n', locale==='en'?'--title=Select Git clones':'--title=Selecionar clones Git'],
      {encoding: 'utf8'}, (error, stdout) => {
        if (!error) return resolve(String(stdout).split('\n').filter(Boolean))
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return reject(new ApplicationError(appError('installZenityToSelectFolders').issue,locale))
        if (error.code === 1) return resolve([])
        reject(error)
      })
  })
}

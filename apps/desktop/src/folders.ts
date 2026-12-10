import { execFile } from 'node:child_process'

export function pickFolders(run = execFile): Promise<string[]> {
  return new Promise((resolve, reject) => {
    run('zenity', ['--file-selection', '--directory', '--multiple', '--separator=\n', '--title=Selecionar clones Git'],
      {encoding: 'utf8'}, (error, stdout) => {
        if (!error) return resolve(String(stdout).split('\n').filter(Boolean))
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return reject(Error('Instale o zenity para escolher pastas'))
        if (error.code === 1) return resolve([])
        reject(error)
      })
  })
}

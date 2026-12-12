import { closeSync, constants, fchmodSync, fstatSync, mkdirSync, openSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { verifyDirectoryWrite } from './folder'

// Linux package hook. Pin each component while walking it, so a link swap cannot redirect chmod.
function prepareRoot() {
  const account=userInfo()
  const root=resolve(process.argv[2] || join(account.homedir,'mirai','workspaces'))
  if(root===sep || root===account.homedir) throw Error('Escolha uma pasta dedicada às atividades: '+root)
  const flags=constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
  let directory=openSync(sep,flags)
  try {
    for(const part of root.split(sep).filter(Boolean)) {
      const path=join('/proc/self/fd',String(directory),part)
      try { mkdirSync(path,{mode:0o700}) }
      catch(error) { if((error as NodeJS.ErrnoException).code!=='EEXIST') throw error }
      const next=openSync(path,flags)
      closeSync(directory)
      directory=next
    }
    const pinned=join('/proc/self/fd',String(directory))
    const stat=fstatSync(directory)
    try { verifyDirectoryWrite(pinned) }
    catch(error) {
      if(stat.uid!==account.uid || (stat.mode & 0o700)===0o700) throw error
      fchmodSync(directory,(stat.mode & 0o7777) | 0o700)
      verifyDirectoryWrite(pinned)
    }
    console.log(`Acesso verificado em ${root} para ${account.username} (uid ${account.uid}).`)
  } catch(error) {
    throw Error(`Falha em ${root} para ${account.username}: ${String(error)}. Corrija o acesso à pasta ou escolha outra raiz em MIRAI_WORKSPACE_ROOT.`)
  } finally { closeSync(directory) }
}

try { prepareRoot() }
catch(error) { console.error((error as Error).message);process.exitCode=1 }

import { ApplicationError, formatMessage, isMessage, type DesktopApi, type Target, type Data, type Message } from '@mirai/contracts'
import { locale } from './locale'

type CommandResult = {ok:true; result:Data} | {ok:false; error:string; issue?:Message}
declare global {
  interface Window {
    miraiTransport?: Omit<DesktopApi,'command'|'pickFolders'> & {
      pickFolders: () => Promise<string[]|Message>
      request: (request: Parameters<DesktopApi['command']>[0]) => Promise<CommandResult>
    }
  }
}

const folderListeners=new Set<(target:Target)=>void>()
export function observeFolderFailures(listener:(target:Target)=>void){
  folderListeners.add(listener)
  return ()=>folderListeners.delete(listener)
}

// An individual file, checkout or CLI can be missing too. Only the root check can block the activity.
export function signalFolder(target:Target){
  if(target.workspaceId)for(const listener of folderListeners)listener(target)
}

// Electron preserves plain data across the isolated preload boundary. Recreate
// the typed application error here so renderer decisions can use its stable code.
export function connectDesktop() {
  const transport = window.miraiTransport
  if (!transport) return
  window.mirai = Object.freeze({ ...transport, async pickFolders() {
    const result = await transport.pickFolders()
    if (isMessage(result)) throw new ApplicationError(result, locale())
    return result
  }, async command(request: Parameters<DesktopApi['command']>[0]) {
    const outcome = await transport.request(request)
    if (outcome.ok) {
      const result = outcome.result
      if(request.action.startsWith('draft.')&&result.missing||isMessage(result.issue)&&result.issue.code==='activityFolderUnavailable')
        signalFolder(request.target)
      return typeof result.error === 'string' && isMessage(result.issue)
        ? {...result,error:formatMessage(result.issue,locale())} : result
    }
    // Raw filesystem failures may arrive without a typed issue. Never parse their localized text.
    const code=outcome.issue?.code
    if(request.action!=='workspace.checkFolder' && (code?
      ['activityFolderUnavailable','theActivityFolderIdentityChanged','theActivityPathChanged','fileReadMissing',
        'fileReadDenied','treeFolderMissing','treeReadDenied','treeAccessDenied','checkoutUnavailableInThisActivity',
        'checkoutUnavailable','createProbeFailed','draftStorageDenied','gitStatus'].includes(code):
      /^(files|draft|git|worktree|terminal|base|editor|chat|session|workspace)\./.test(request.action)))
      signalFolder(request.target)
    if (outcome.issue) throw new ApplicationError(outcome.issue, locale())
    throw Error(outcome.error)
  } })
}

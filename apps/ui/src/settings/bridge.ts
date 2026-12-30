import { ApplicationError, formatMessage, isMessage, type DesktopApi, type Data, type Message } from '@mirai/contracts'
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
      return typeof result.error === 'string' && isMessage(result.issue)
        ? {...result,error:formatMessage(result.issue,locale())} : result
    }
    if (outcome.issue) throw new ApplicationError(outcome.issue, locale())
    throw Error(outcome.error)
  } })
}

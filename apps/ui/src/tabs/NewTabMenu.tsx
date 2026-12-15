import { t } from '../settings/text'
import type { Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { createUntitledFile } from '../files/FileView'
import { useCreateSession } from '../sessions/SessionActions'
import { createTerminal } from '../worktrees/Terminals'
import { MenuButton } from '../ui/Menu'
import { useAction } from '../ui/useAction'

type Props = {activity:Target; resourceTarget:Target; open:(tab:WorkspaceTab)=>void; split?:()=>void}

export function NewTabMenu({activity,resourceTarget,open,split}:Props) {
  const {busy,error,setError,run}=useAction()
  const createSession=useCreateSession(activity)

  async function create(kind:'session'|'file'|'terminal',close:()=>void) {
    if(busy) return
    const tab=await run(async():Promise<WorkspaceTab>=>{
      if(kind==='session') return {kind,target:await createSession()}
      if(kind==='terminal') return createTerminal(resourceTarget)
      return createUntitledFile(resourceTarget)
    })
    if(tab){close();open(tab)}
  }

  return <MenuButton label={t('createInNewTab')} buttonLabel={t('newTab')} title={t('newTab')} className="icon-button" role="menu"
    menuClassName="new-tab-menu" button={<Icon name="add"/>} onOpen={()=>setError('')}>
    {close=><>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('session',close)}><Icon name="chat"/>{t('newSession')}</button>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('file',close)}><Icon name="file"/>{t('newFile')}</button>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('terminal',close)}><Icon name="terminal"/>{t('newTerminal')}</button>
      {split && <button type="button" role="menuitem" disabled={busy} onClick={()=>{close();split()}}><Icon name="panel"/>{t('splitRight')}</button>}
      {error && <p className="menu-note" role="alert">{error}</p>}
    </>}
  </MenuButton>
}

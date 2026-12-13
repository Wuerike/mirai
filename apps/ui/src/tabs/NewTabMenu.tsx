import { t } from '../settings/text'
import type { Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { createUntitledFile } from '../files/FileView'
import { useCreateSession } from '../sessions/SessionActions'
import { createTerminal } from '../worktrees/Terminals'
import { MenuButton } from '../ui/Menu'
import { useAction } from '../ui/useAction'

type Props = {activity:Target; resourceTarget:Target; open:(tab:WorkspaceTab)=>void}

export function NewTabMenu({activity,resourceTarget,open}:Props) {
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

  return <MenuButton label={t("Criar em nova aba")} buttonLabel={t("Nova aba")} title={t("Nova aba")} className="icon-button" role="menu"
    menuClassName="new-tab-menu" button={<Icon name="add"/>} onOpen={()=>setError('')}>
    {close=><>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('session',close)}><Icon name="chat"/>{t("Nova sessão")}</button>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('file',close)}><Icon name="file"/>{t("Novo arquivo")}</button>
      <button type="button" role="menuitem" disabled={busy} onClick={()=>void create('terminal',close)}><Icon name="terminal"/>{t("Novo terminal")}</button>
      {error && <p className="menu-note" role="alert">{error}</p>}
    </>}
  </MenuButton>
}

import { t } from '../settings/text'
import type { Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import {useLayoutEffect,useRef} from 'react'
import {cancelGuidedMenu,guidedMenuKey,registerGuidedMenu,useBindings} from '../settings/keyboard'
import { useCreateSession } from '../sessions/SessionActions'
import { createTerminal } from '../worktrees/Terminals'
import { MenuButton } from '../ui/Menu'
import { useAction } from '../ui/useAction'

type Props = {activity:Target; resourceTarget:Target; tabs:WorkspaceTab[]; open:(tab:WorkspaceTab)=>void}

export function NewTabMenu({activity,resourceTarget,tabs,open}:Props) {
  const {busy,error,setError,run}=useAction()
  const menu=useRef<HTMLDivElement|null>(null),origin=useRef<HTMLElement|null>(null),chosen=useRef(false)
  useBindings()
  function close(){menu.current?.hidePopover()}
  function choose(id:string){
    if(busy)return
    chosen.current=true
    if(id==='app.newFile')newFile(close)
    else void create(id==='app.newSession'?'session':'terminal',close)
  }
  useLayoutEffect(()=>{
    if(!menu.current)return
    return registerGuidedMenu(menu.current,{
      open:target=>{origin.current=target instanceof HTMLElement?target:null;chosen.current=false;menu.current?.showPopover()},choose
    })
  })
  const key=(id:string)=>{
    const trigger=menu.current?.previousElementSibling
    return trigger?guidedMenuKey(id,origin.current??trigger).split(' ').at(-1)??'':''
  }
  function newFile(close:()=>void){
    const used=new Set(tabs.flatMap(tab=>tab.kind==='untitled'?[tab.number]:[]))
    let number=1
    while(used.has(number))number++
    const {environmentId,workspaceId,projectId,worktreeId}=resourceTarget
    close()
    open({kind:'untitled',target:{environmentId,workspaceId,...projectId&&{projectId},...worktreeId&&{worktreeId}},id:crypto.randomUUID(),number})
  }
  const createSession=useCreateSession(activity)

  async function create(kind:'session'|'terminal',close:()=>void) {
    if(busy) return
    const tab=await run(async():Promise<WorkspaceTab>=>{
      if(kind==='session') return {kind,target:await createSession()}
      return createTerminal(resourceTarget)
    })
    if(tab){close();open(tab)}
  }

  return <MenuButton label={t('createInNewTab')} buttonLabel={t('newTab')} title={t('newTab')} className="icon-button" role="menu"
    menuClassName="new-tab-menu" button={<Icon name="add"/>} popupRef={element=>{menu.current=element}} onOpen={()=>setError('')}
    onClose={()=>{
      cancelGuidedMenu()
      const previous=origin.current
      origin.current=null
      if(previous&&!chosen.current)requestAnimationFrame(()=>previous.focus({preventScroll:true}))
      chosen.current=false
    }}>
    {close=><>
      <button type="button" role="menuitem" disabled={busy} data-shortcut={key("app.newSession")} onClick={()=>{chosen.current=true;void create('session',close)}}><Icon name="chat"/>{t('newSession')}</button>
      <button type="button" role="menuitem" disabled={busy} data-shortcut={key("app.newTerminal")} onClick={()=>{chosen.current=true;void create('terminal',close)}}><Icon name="terminal"/>{t('newTerminal')}</button>
      <button type="button" role="menuitem" disabled={busy} data-shortcut={key("app.newFile")} onClick={()=>{chosen.current=true;newFile(close)}}><Icon name="file"/>{t('newFile')}</button>
      {error && <p className="menu-note" role="alert">{error}</p>}
    </>}
  </MenuButton>
}

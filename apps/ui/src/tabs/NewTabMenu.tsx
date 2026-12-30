import { MenuItem, MenuButton } from '../ui'
import { t } from '../settings/text'
import type { Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import {useLayoutEffect,useRef} from 'react'
import {cancelGuidedMenu,guidedMenuKey,registerGuidedMenu,useBindings} from '../settings/keyboard'
import { useTabCreation } from './useTabCreation'
import { CreationIssue } from './CreationIssue'

type Props = {activity:Target; resourceTarget:Target; tabs:WorkspaceTab[]; open:(tab:WorkspaceTab)=>void}

export function NewTabMenu({activity,resourceTarget,tabs,open}:Props) {
  const creation=useTabCreation(activity,resourceTarget,tab=>{close();open(tab)})
  const {create,busy,issue,refresh}=creation
  const checking=issue?.outcome==='unknown'
  const menu=useRef<HTMLDivElement|null>(null),origin=useRef<HTMLElement|null>(null),chosen=useRef(false)
  useBindings()
  function close(){menu.current?.hidePopover()}
  function choose(id:string){
    if(busy||checking&&id!=='app.newFile')return
    if(id==='app.newFile'){chosen.current=true;newFile(close)}
    else start(id==='app.newSession'?'session':'terminal')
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
  function start(kind:'session'|'terminal'){
    chosen.current=true
    const trigger=menu.current?.previousElementSibling
    close()
    if(trigger instanceof HTMLElement)trigger.focus({preventScroll:true})
    void create(kind)
  }

  return <><MenuButton label={t('createInNewTab')} buttonLabel={t('newTab')} title={t('newTab')} className="icon-button" role="menu"
    menuClassName="new-tab-menu" button={<Icon name="add"/>} popupRef={element=>{menu.current=element}} onOpen={refresh}
    onClose={()=>{
      cancelGuidedMenu()
      const previous=origin.current
      origin.current=null
      if(previous&&!chosen.current)requestAnimationFrame(()=>previous.focus({preventScroll:true}))
      chosen.current=false
    }}>
    {close=><>
      <MenuItem disabled={busy||checking} data-shortcut={key("app.newSession")} onClick={()=>start('session')}><Icon name="chat"/>{t('newSession')}</MenuItem>
      <MenuItem disabled={busy||checking} data-shortcut={key("app.newTerminal")} onClick={()=>start('terminal')}><Icon name="terminal"/>{t('newTerminal')}</MenuItem>
      <MenuItem disabled={busy} data-shortcut={key("app.newFile")} onClick={()=>{chosen.current=true;newFile(close)}}><Icon name="file"/>{t('newFile')}</MenuItem>
    </>}
  </MenuButton>
  {!creation.reportedByActivity&&<CreationIssue creation={creation}/>}</>
}

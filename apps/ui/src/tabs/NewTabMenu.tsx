import { t } from '../settings/text'
import type { TabSide, Target, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import {useLayoutEffect,useRef,useState} from 'react'
import {cancelGuidedMenu,guidedMenuKey,registerGuidedMenu,useBindings} from '../settings/keyboard'
import {fileNameIssue} from '@mirai/contracts'
import {Dialog} from '../ui/Dialog'
import { createFile,suggestFile } from '../files/FileView'
import { useCreateSession } from '../sessions/SessionActions'
import { createTerminal } from '../worktrees/Terminals'
import { MenuButton } from '../ui/Menu'
import { useAction } from '../ui/useAction'

type Props = {activity:Target; resourceTarget:Target; open:(tab:WorkspaceTab)=>void; split?:{side:TabSide;run:()=>void}[]}

const splitLabels={left:'splitLeft',right:'splitRight',top:'splitUp',bottom:'splitDown'} as const

export function NewTabMenu({activity,resourceTarget,open,split}:Props) {
  const {busy,error,setError,run}=useAction()
  const menu=useRef<HTMLDivElement|null>(null),origin=useRef<HTMLElement|null>(null),chosen=useRef(false)
  useBindings()
  function close(){menu.current?.hidePopover()}
  function choose(id:string){
    if(busy)return
    chosen.current=true
    if(id==='app.newFile')void nameFile(close)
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
  const [draft,setDraft]=useState<Awaited<ReturnType<typeof suggestFile>>>()
  async function nameFile(close:()=>void){
    const proposal=await run(()=>suggestFile(resourceTarget))
    if(proposal){close();setDraft(proposal)}
  }
  async function save(){
    if(!draft||busy)return
    const {target,name}=draft
    const issue=fileNameIssue(name,!target.worktreeId)
    if(issue){setError(issue);return}
    const tab=await run(async()=>{
      try{return await createFile(target,name)}
      catch(err){if(/EEXIST/.test(String(err)))throw Error(t('takenFileName',name));throw err}
    })
    if(tab){setDraft(undefined);open(tab)}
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

  return <><MenuButton label={t('createInNewTab')} buttonLabel={t('newTab')} title={t('newTab')} className="icon-button" role="menu"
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
      <button type="button" role="menuitem" disabled={busy} data-shortcut={key("app.newFile")} onClick={()=>{chosen.current=true;void nameFile(close)}}><Icon name="file"/>{t('newFile')}</button>
      {split?.map(({side,run})=><button key={side} type="button" role="menuitem" disabled={busy} onClick={()=>{close();run()}}><Icon name="panel"/>{t(splitLabels[side])}</button>)}
      {error && <p className="menu-note" role="alert">{error}</p>}
    </>}
  </MenuButton>
    {draft&&<Dialog label={t('newFile')} onClose={()=>{if(!busy)setDraft(undefined)}}>
      <form className="stack new-file-form" onSubmit={event=>{event.preventDefault();void save()}}>
        <h2>{t('newFile')}</h2>
        <p>{t('createOnDisk')} <code>{draft.folder}</code></p>
        <label>{t('newFileName')}<input required value={draft.name} disabled={busy}
          onFocus={event=>event.currentTarget.select()} onChange={event=>{setError('');setDraft({...draft,name:event.target.value})}}/></label>
        {error&&<p role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" disabled={busy} onClick={()=>setDraft(undefined)}>{t('cancel')}</button>
          <button type="submit" disabled={busy} className="primary">{t('createFileAction')}</button>
        </div>
      </form>
    </Dialog>}
  </>
}

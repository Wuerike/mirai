import {useId,useRef,useState,useSyncExternalStore} from 'react'
import {preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {Check,Button,ConfirmDialog} from '../ui'
import {t} from './text'
import {useLocale} from './locale'
import {resolveConflict,refreshConflict,dismissConflict,useProfile,type PreferenceScope,type Conflict} from './profile'
import {conflictController,protectedConflict,type ConflictItem} from './preferenceConflict'
import {ConflictIssue} from './ConflictIssue'
import type {ActionReport} from '../tabs/tabRecovery'

const active=new WeakMap<Conflict,ReturnType<typeof conflictController>>()
function forConflict(scope:PreferenceScope,conflict:Conflict){
 const existing=active.get(conflict)
 if(existing)return existing
 const controller=conflictController(conflict,async(action,choices)=>{
  let issue:ActionReport|undefined
  const failed=(_:unknown,report?:ActionReport)=>{issue=report}
  if(action==='discard')await dismissConflict(scope,conflict)
  else if(action==='refresh')await refreshConflict(scope,conflict,failed)
  else await resolveConflict(scope,choices,conflict,failed,action==='verify')
  return issue
 })
 active.set(conflict,controller)
 return controller
}
export function PreferenceConflicts({scope}:{scope:PreferenceScope}){
 const {conflicts}=useProfile(),conflict=conflicts[scope]
 return conflict?<ConflictChoices key={forConflict(scope,conflict).key} scope={scope} conflict={conflict}/>:null
}
function Difference({item,index,doc,selected,choose,blocked}:{
 item:ConflictItem;index:number;doc:Conflict['doc'];selected?:boolean;choose:(value:boolean)=>void;blocked:boolean
}){
 const name=useId()
 const language=useLocale()
 const hidden=protectedConflict(doc,item)
 const [shown,reveal]=useState(false)
 const title=doc==='keys'?t('simultaneousRule',String(index+1)):Object.hasOwn(preferenceCatalog,item.id)?
  preferenceCatalog[item.id as keyof typeof preferenceCatalog].title[language]:t('simultaneousOther',String(index+1))
 const visible=!hidden||shown
 const format=(value:unknown)=>value===undefined?t('simultaneousRemove'):JSON.stringify(value)
 return <fieldset data-conflict-index={index}>
  <legend>{title}</legend>
  {hidden&&<Button size="sm" aria-expanded={shown} onClick={()=>reveal(!shown)}>{t(shown?'simultaneousHide':'simultaneousShow')}</Button>}
  {visible&&<>
   {doc==='settings'&&<code>{item.id}</code>}
   <p>{t('previousSetting')} · <code>{format(item.before)}</code></p>
  </>}
  {([true,false] as const).map(local=><label key={String(local)}>
    <Check type="radio" name={name} data-choose={local?'local':'disk'} disabled={blocked}
     checked={selected===local} onChange={()=>choose(local)}/>
    <span>{t(local?'keepMirai':'useDisk')}{visible&&<> · <code>{format(local?item.local:item.disk)}</code></>}</span>
   </label>)}
 </fieldset>
}
function ConflictChoices({scope,conflict}:{scope:PreferenceScope;conflict:Conflict}){
 const controller=forConflict(scope,conflict)
 const {choices,busy,issue}=useSyncExternalStore(controller.subscribe,controller.get)
 const [discard,confirm]=useState<Conflict>()
 const panel=useRef<HTMLElement>(null)
 const title=useId()
 const items=controller.items??[]
 const count=items.filter(item=>Object.hasOwn(choices,item.id)).length
 const blocked=!!busy||!!issue&&issue.outcome!=='unchanged'
 async function apply(abandon=false){
  confirm(undefined)
  const page=panel.current?.closest('.settings-detail,.first-use-guide')
  await controller.run(abandon)
  requestAnimationFrame(()=>{
   if(document.activeElement!==document.body&&document.activeElement!==panel.current)return
   const current=panel.current??page?.querySelector<HTMLElement>(`.preference-conflicts[data-scope="${scope}"]`)
   const recovery=current?.querySelector<HTMLElement>('.conflict-issue button')??current?.querySelector<HTMLElement>('input:enabled')
   if(recovery)recovery.focus()
   else page?.querySelector<HTMLElement>('.settings-row :is(input,button,select):enabled,.settings-actions button:enabled')?.focus()
  })
 }
 return <section ref={panel} className="field-group preference-conflicts" data-scope={scope} aria-labelledby={title}>
  <h3 id={title}>{t('simultaneousEdit')}</h3>
  <p role="alert">{t('simultaneousReview',conflict.doc==='keys'?'keybindings.json':'settings.json')}</p>
  {items.map((item,index)=><Difference key={item.id} item={item} index={index} doc={conflict.doc}
    selected={Object.hasOwn(choices,item.id)?choices[item.id]:undefined} choose={local=>controller.choose(item.id,local)} blocked={blocked}/>)}
  {!!items.length&&<p role="status">{t('simultaneousCount',String(count),String(items.length))}</p>}
  {issue&&<ConflictIssue issue={issue} busy={busy} recover={()=>void apply()}/>}
  <div className="settings-actions">
   <Button data-apply-conflict variant="primary" disabled={!items.length||count!==items.length||!!issue||!!busy}
     onClick={()=>void apply()}>{t(busy?'loading':'apply')}</Button>
   <Button data-discard-conflict disabled={!!busy||issue?.outcome==='unknown'} onClick={()=>confirm(conflict)}>{t('simultaneousDiscard')}</Button>
  </div>
  {discard===conflict&&<ConfirmDialog tone="danger" title={t('simultaneousDiscardTitle')} confirm={t('simultaneousDiscard')}
    onConfirm={()=>void apply(true)} onClose={()=>confirm(undefined)}><p>{t('simultaneousDiscardHint')}</p></ConfirmDialog>}
 </section>
}

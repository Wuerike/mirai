import { Check, Button } from '../ui'
import {validRule} from '../../../../packages/contracts/src/bindings'
import {t} from './text'
import {useState,useRef,useSyncExternalStore} from 'react'
import {protectedConflict} from './preferenceConflict'
import {ImportIssue} from './ImportIssue'
import {importController} from './importRecovery'
import type {ActionReport} from '../tabs/tabRecovery'
import {planImport} from '../../../../packages/contracts/src/importPlan'
import {appBindings,baseRules,commandId} from './keymap'
import {profile,saveDocument} from './profile'
import {commandRows} from './keyboard'
import {ExportSettings,hasExport} from './ExportSettings'

export async function commands(){
 const [monaco,markdown]=await Promise.all([import('./monacoBindings'),import('./markdownBindings')])
 monaco.installMonacoBindings();markdown.installMarkdownBindings()
 return [...new Set(commandRows().map(row=>commandId(row.id)))]
}
function PrivateData({children,label}:{children:React.ReactNode;label:string}){
 const [visible,show]=useState(false)
 return <><Button size="sm" aria-expanded={visible} onClick={()=>show(!visible)}>{visible?t('simultaneousHide'):label}</Button>
 {visible&&children}</>
}
const controller=importController(async(doc,input)=>{
 const available=doc==='keys'?await commands():[]
 const base=profile()[doc]
 return {base,items:planImport(doc,base,input,available,doc==='keys'?baseRules(commandRows()):[])}
},async({doc,next,base},verify)=>{
 let failure:ActionReport|undefined
 const ok=await saveDocument(doc,next,base,undefined,(_,issue)=>{failure=issue},'advanced',verify)
 return failure??ok
})
export function ImportPreview(){
 const {plan,undo,busy,issue,kind,position,done}=useSyncExternalStore(controller.subscribe,controller.get)
 const input=useRef<HTMLInputElement>(null)
 const recoveryAction=useRef<HTMLButtonElement>(null)
 const owner=useRef<HTMLDetailsElement>(null)
 const blocked=!!busy||issue?.outcome==='unknown'
 const reading=issue?.operation==='preferences:import'
 async function run(action:()=>Promise<void>|undefined){
  await action()
  requestAnimationFrame(()=>{
   const panel=owner.current
   if(!panel||!panel.open||document.activeElement!==document.body&&!panel.contains(document.activeElement))return
   const next=recoveryAction.current??
    panel.querySelector<HTMLElement>('[data-import-item]:enabled,[data-undo-import]:enabled')??input.current
   next?.focus()
  })
 }
 function recover(){
  if(kind==='syntax'||kind==='shape')input.current?.focus()
  else void run(controller.retry)
 }
 const select=controller.select
 const supported=plan?.items.filter(item=>item.status!=='unsupported')??[]
 const ignored=plan?.items.filter(item=>item.status==='unsupported')??[]
 const conflicts=plan?.items.filter(item=>item.status==='conflict')??[]
 const replacing=conflicts.filter(item=>item.selected).length
 const labels=new Map(appBindings().map(row=>[commandId(row.id),row.label]))
 function describe(value:unknown){
   if(!validRule(value))return JSON.stringify(value)??'—'
   const id=value.command.replace(/^-/,'')
   return [value.key,labels.get(id)??id].filter(Boolean).join(' · ')
 }
 return <details ref={owner} open={hasExport()||!!plan||!!undo||!!issue||!!busy||!!done} className="preference-transfer">
 <summary>{t('transferSettings')}</summary>
 <label className="import-picker">{t('importSettingsOrKeys')}
 <span className="button-link">{t('importChoose')}</span>
 <input className="sr-only" ref={input} data-import-file type="file" disabled={blocked} accept=".json,.jsonc" onChange={e=>{
   const file=e.target.files?.[0]
   e.target.value=''
   if(file)void run(()=>controller.preview(file))
 }}/></label>
 {busy&&<p role="status">{t('loading')}</p>}
 {done&&<p role="status" data-import-result={done}>{t(done==='undo'?'importUndone':'importApplied')}</p>}
 {reading&&issue&&<>
   <ImportIssue actionRef={recoveryAction} issue={issue} kind={kind} position={position} busy={busy} recover={recover}/>
   <Button onClick={()=>void run(async()=>controller.cancel())} disabled={busy}>{t('cancel')}</Button>
 </>}
 {plan&&!reading&&<section><h3>{t('reviewImport')} · {plan.doc==='keys'?'keybindings.json':'settings.json'}</h3>
 {!supported.length?<p role="status" className="import-empty">{t('importNone')}</p>:
  <p role="status">{t('importConflictCount',conflicts.length,replacing)}</p>}
 {!!conflicts.length&&<div className="settings-actions"><Button disabled={blocked} data-keep-all onClick={()=>select(false)}>{t('keepCurrentValues')}</Button>
 <Button disabled={blocked} data-replace-all onClick={()=>select(true)}>{t('replaceConflicts')}</Button></div>}
 {!!supported.length&&<div className="import-list">{supported.map(item=><div className="import-choice" key={item.id}><label>
 <Check disabled={blocked} data-import-item checked={item.selected} onChange={e=>select(e.target.checked,item)}/>
 <span>{plan.doc==='keys'?describe(item.value):item.name} · {item.status==='conflict'?t('conflictingItem'):t('supportedItem')}
 {plan.doc==='keys'?(item.current!==undefined&&<small>{t('currentShortcut',describe(item.current))}</small>):
    !protectedConflict('settings',{id:item.name,before:item.current,local:item.value,disk:undefined})&&<small>{JSON.stringify(item.current)??'—'} → {JSON.stringify(item.value)}</small>}</span></label>
 {(plan.doc==='keys'||protectedConflict('settings',{id:item.name,before:item.current,local:item.value,disk:undefined}))&&
 <PrivateData label={t('simultaneousShow')}><pre>{JSON.stringify({current:item.current,value:item.value},null,2)}</pre></PrivateData>}
 </div>)}</div>}
 {!!ignored.length&&<details className="import-ignored" key={ignored[0].id}>
 <summary>{t('ignoredImportItems',ignored.length)}</summary>
 <PrivateData label={t('importReveal')}><ul>{ignored.map(item=><li key={item.id}>{item.name}</li>)}</ul></PrivateData>
 </details>}
 {!!supported.length&&plan.next===plan.base&&<p role="status" data-import-no-change>{t('importNoChange')}</p>}
 {issue&&kind==='apply'&&<ImportIssue actionRef={recoveryAction} issue={issue} kind={kind} busy={busy} recover={recover}/>}
 <div className="settings-actions"><Button disabled={blocked} onClick={()=>void run(async()=>controller.cancel())}>{t('cancel')}</Button>
 <Button variant="primary" disabled={!!issue||!!busy||plan.next===plan.base} data-apply-import onClick={()=>void run(()=>controller.save('apply'))}>{t('applyImport')}</Button></div></section>}
 {undo&&!plan&&!reading&&<>
 {issue&&kind==='undo'&&<ImportIssue actionRef={recoveryAction} issue={issue} kind={kind} busy={busy} recover={recover}/>}
 <Button disabled={!!issue||!!busy} data-undo-import onClick={()=>void run(()=>controller.save('undo'))}>{t('undoImport')}</Button>
 </>}
 <ExportSettings commands={commands}/>
 </details>
}

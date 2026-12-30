import {useRef,useSyncExternalStore,useState} from 'react'
import { Button } from '../ui'
import {t} from './text'
import {exportSettings} from '../../../../packages/contracts/src/exportSettings'
import {baseRules} from './keymap'
import {commandRows} from './keyboard'
import {conditionKeys} from '../../../../packages/contracts/src/when'
import {exportController} from './exportRecovery'
import {ExportIssue} from './ExportIssue'

function makeController(commands:()=>Promise<string[]>){
 return exportController({
  read:async()=>window.mirai?.openPreferences?.('{}','[]',false),
  build:async(doc,source)=>{
   if(doc==='settings')return exportSettings(doc,source,[])
   const available=await commands()
   const contexts=new Set(['editorTextFocus','editorReadonly','editorFocus','terminalFocus','inputFocus','filesExplorerFocus',
    'editorLangId',...baseRules(commandRows()).flatMap(rule=>conditionKeys(rule.when)??[])])
   return exportSettings(doc,source,available,[...contexts])
  },
  write:async(doc,text,id)=>window.mirai?.exportPreferences?.(doc,text,id),
  verify:async id=>window.mirai?.exportStatus?.(id)
 })
}
let active:ReturnType<typeof makeController>|undefined
export function hasExport(){return !!active?.get().doc}
export function ExportSettings({commands}:{commands:()=>Promise<string[]>}){
 const [controller]=useState(()=>{
  active??=makeController(commands)
  return active
 })
 const {doc,preview,result,issue,kind,busy}=useSyncExternalStore(controller.subscribe,controller.get)
 const [shown,reveal]=useState(false)
 const owner=useRef<HTMLDivElement>(null)
 const blocked=busy||issue?.outcome==='unknown'
 async function run(action:()=>Promise<void>|void){
  reveal(false)
  await action()
  requestAnimationFrame(()=>{
   const panel=owner.current
   if(!panel||document.activeElement!==document.body&&!panel.contains(document.activeElement))return
   const next=panel.querySelector<HTMLElement>('.export-issue button,[data-export-result],[data-export-empty],[data-export-save]:enabled')??
    panel.querySelector<HTMLElement>(`[data-export-preview="${controller.get().doc??doc??'settings'}"]`)
   next?.focus()
  })
 }
 const name=doc==='settings'?'settings.json':'keybindings.json'
 return <div className="settings-actions export-actions" ref={owner}>
 {(['settings','keys'] as const).map(target=>
  <Button disabled={blocked} data-export-preview={target} key={target} onClick={()=>void run(()=>controller.preview(target))}>
   {t('exportFileAction')} {target==='settings'?'settings.json':'keybindings.json'}
  </Button>)}
 {busy&&<p role="status">{t('loading')}</p>}
 {preview&&<section className="export-preview">
  <h3>{t('exportPreviewTitle',name)}</h3>
  <p role="status" data-omitted>{t('exportCount',preview.count,preview.omitted.length)}</p>
  {!preview.count&&<p role="status" tabIndex={-1} data-export-empty>{t('exportEmpty')}</p>}
  <Button size="sm" aria-expanded={shown} onClick={()=>reveal(!shown)}>{t(shown?'simultaneousHide':'simultaneousShow')}</Button>
  {shown&&<pre>{preview.text}{preview.omitted.length?'\n'+t('omittedItems')+' · '+preview.omitted.join(', '):''}</pre>}
  {result&&<p role="status" tabIndex={-1} data-export-result={result}>{t(result==='saved'?'exportSaved':'exportCancelled')}</p>}
 </section>}
 {issue&&<ExportIssue issue={issue} kind={kind} busy={busy} recover={()=>void run(controller.retry)} dismiss={()=>void run(controller.dismiss)}/>}
 {preview&&<Button variant="primary" data-export-save disabled={!preview.count||!!issue||!!busy} onClick={()=>void run(controller.save)}>{t('save')} {name}</Button>}
 {preview&&!issue&&<Button disabled={busy} onClick={()=>void run(controller.dismiss)}>{t('close')}</Button>}
 </div>
}

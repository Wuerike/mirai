import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {Target,ConflictFile,BaseOperation} from '@mirai/contracts'
import {Button,Select,Textarea} from '../ui'
import {t} from '../settings/text'
import {locale} from '../settings/locale'
import type {conflictController} from '../files/conflictRecovery'
import {adviceController,type GuideProvider} from './adviceRecovery'
import {AdviceIssue} from './AdviceIssue'

export type AdviceSessions=Map<string,ReturnType<typeof adviceController>>
export function BaseProposals({target,op,data,controller,sessions,manual}:{
 target:Target;op:BaseOperation;data:ConflictFile;controller:ReturnType<typeof conflictController>;sessions:AdviceSessions;manual:()=>void
}){
 const [provider,choose]=useState<GuideProvider>('codex')
 const [agents]=useState(()=>{
  function get(agent:GuideProvider){
   const key=JSON.stringify([op.id,data.file,data.revision,agent])
   const cached=sessions.get(key)
   if(cached)return cached
   const advice=adviceController(target,op,data,agent,request=>window.mirai!.command(request),()=>{
    const state=controller.get()
    if(!state.busy&&!state.issue&&state.view?.data?.revision===data.revision)return state.text
   },controller.edit)
   sessions.set(key,advice)
   return advice
  }
  return {codex:get('codex'),claude:get('claude')}
 })
 const agent=agents[provider]
 const {question,history,proposals,issue,busy,stale}=useSyncExternalStore(agent.subscribe,agent.get)
 const guide=useRef<HTMLDetailsElement>(null)
 const field=useRef<HTMLTextAreaElement>(null)
 const last=useRef<number>(undefined)
 function recover(){
  agent.dismiss()
  if(issue?.cause==='baseStale'){void controller.read(data.file);return}
  if(issue?.operation==='base.read'){
   const button=guide.current?.querySelector<HTMLButtonElement>(last.current===undefined?'[data-approve-all]':'[data-proposal="'+last.current+'"] [data-approve]')
   if(button){button.focus();return}
  }
  field.current?.focus()
 }
 function apply(index?:number){
  last.current=index
  void agent.apply(index)
 }
 return <details className="base-guide" ref={guide}>
  <summary>{t('baseAI')}</summary>
  <div className="base-row">
   <Select aria-label={t('baseAI')} value={provider} disabled={busy} onChange={e=>choose(e.target.value==='claude'?'claude':'codex')}>
    <option value="codex">Codex</option><option value="claude">Claude</option>
   </Select>
   <span>{t('baseScope')}</span>
  </div>
  {history.map(turn=><div key={turn.id}><strong>{turn.question}</strong><p>{turn.message}</p></div>)}
  {issue&&<AdviceIssue issue={issue} stale={stale} recover={recover} manual={()=>{agent.dismiss();manual()}}/>}
  {proposals.map(p=><section data-proposal={p.index} key={p.index}>
   <strong>{t('baseSuggestion',p.index+1)}</strong>
   <p>{p.mine}</p><p>{p.incoming}</p><p>{p.reason}</p>
   <pre>{p.result||t('adviceDeleteBlock')}</pre>
   <Button data-approve="" disabled={busy} onClick={()=>apply(p.index)}>{t('baseApprove')}</Button>
  </section>)}
  {proposals.length>1&&<Button data-approve-all="" disabled={busy} onClick={()=>apply()}>{t('baseApproveAll')}</Button>}
  <div className="base-row">
   <Textarea ref={field} aria-label={t('baseQuestion')} placeholder={t('baseQuestion')} rows={2} value={question}
    disabled={busy} onChange={e=>agent.ask(e.target.value)}/>
   <Button data-analysis="" loading={busy} onClick={()=>void agent.analyze(locale())}>{t('baseAnalyze')}</Button>
  </div>
 </details>
}

import {useState} from 'react'
import {command,type Target,type ConflictFile} from '@mirai/contracts'
import type {Advice} from '../../../../packages/contracts/src/conflictModel'
import {Button,Select,Textarea} from '../ui'
import {useAction} from '../ui/useAction'
import {t} from '../settings/text'
import {locale} from '../settings/locale'
import {review,approve} from './baseAdvice'

export function BaseProposals({target,id,data,text,edit}:{target:Target;id:string;data:ConflictFile;text:string;edit:(text:string)=>void}){
 const [provider,choose]=useState('codex')
 const [history,record]=useState<{id:string;question:string;message:string}[]>([])
 const [question,ask]=useState('')
 const [proposals,set]=useState<ReturnType<typeof review>>([])
 const [stale,warn]=useState(false)
 const {busy,run,error}=useAction()
 function send(){
  void run(async()=>{
   const advice=await window.mirai!.command(command('base.guide',target,{provider,id,file:data.file,revision:data.revision,
    text,history,question,language:locale()})) as Advice
   record([...history,{id:crypto.randomUUID(),question,message:advice.message}])
   ask('')
   warn(false)
   set(review(text,advice))
  })
 }
 function apply(selected:typeof proposals){
  const result=approve(text,selected)
  warn(!!result.stale)
  edit(result.text)
  set(proposals.filter(p=>!selected.includes(p)))
 }
 return <details className="base-guide">
  <summary>{t('baseAI')}</summary>
  <div className="base-row">
   <Select aria-label={t('baseAI')} value={provider} disabled={busy} onChange={e=>{choose(e.target.value);record([]);set([])}}>
    <option value="codex">Codex</option><option value="claude">Claude</option>
   </Select>
   <span>{t('baseScope')}</span>
  </div>
  {history.map(turn=><div key={turn.id}><strong>{turn.question}</strong><p>{turn.message}</p></div>)}
  {error&&<p role="alert">{t('baseAgentError')} {error}</p>}
  {stale&&<p role="alert">{t('baseObsolete')}</p>}
  {proposals.map(p=><section key={p.index}>
   <strong>{t('baseSuggestion',p.index+1)}</strong>
   <p>{p.mine}</p><p>{p.incoming}</p><p>{p.reason}</p>
   <pre>{p.result}</pre>
   <Button disabled={busy} onClick={()=>apply([p])}>{t('baseApprove')}</Button>
  </section>)}
  {proposals.length>1&&<Button disabled={busy} onClick={()=>apply(proposals)}>{t('baseApproveAll')}</Button>}
  <div className="base-row">
   <Textarea aria-label={t('baseQuestion')} placeholder={t('baseQuestion')} rows={2} value={question} disabled={busy} onChange={e=>ask(e.target.value)}/>
   <Button loading={busy} onClick={send}>{t('baseAnalyze')}</Button>
  </div>
 </details>
}

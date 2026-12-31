import type {ActionReport} from '../tabs/tabRecovery'
import { sessionKey, type Target } from '@mirai/contracts'

export const composerKey = (target: Target) => JSON.stringify([sessionKey(target), target.conversationId ?? ''])
export const composerFieldId = (key: string) => 'chat-message-' + encodeURIComponent(key)
const draftKey = (key: string) => `mirai.draft.${key}`

export const composerFills = new EventTarget()
const sending=new Set<string>()

function displayDraft(key:string,text:string,focus:boolean){
  composerFills.dispatchEvent(new CustomEvent(key,{detail:{text,focus}}))
}

// Keep the persisted draft for recovery until a receipt arrives. A new edit owns the field immediately.
export function takeComposerDraft(target:Target,text:string){
  const key=composerKey(target)
  sending.add(key)
  displayDraft(key,'',false)
  return (accepted:boolean)=>{
    if(!sending.delete(key))return
    if(!accepted)displayDraft(key,text,false)
    else if(readComposerDraft(target)===text)writeComposerDraft(key,'')
  }
}

const unsaved=new Map<string,{text:string;issue:ActionReport}>()
const listeners=new Set<()=>void>()
export function subscribeDraft(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
export function draftFailure(target:Target){return unsaved.get(composerKey(target))?.issue}
export function retryDraft(target:Target){
  const key=composerKey(target)
  const draft=unsaved.get(key)
  if(draft)saveDraft(key,draft.text)
}

export function readComposerDraft(target: Target) {
  const id=composerKey(target)
  if(sending.has(id))return ''
  const pending=unsaved.get(id)
  if(pending)return pending.text
  const current=localStorage.getItem(draftKey(id))
  if(current!==null)return current
  const previous=localStorage.getItem(draftKey(target.conversationId??sessionKey(target)))
  if(previous!==null)writeComposerDraft(id,previous)
  return previous??''
}

function persistDraft(key:string,text:string){
  const storageKey=draftKey(key)
  if(text)localStorage.setItem(storageKey,text)
  else localStorage.removeItem(storageKey)
}

export function writeComposerDraft(key: string, text: string) {
  sending.delete(key)
  saveDraft(key,text)
}

function saveDraft(key:string,text:string){
  const previous=unsaved.get(key)
  let cause='invalidResponse'
  try{persistDraft(key,text)}catch(error){cause=storageCause(error)}
  try{
    if(localStorage.getItem(draftKey(key))===(text||null)){
      // Retire the old key only after confirming the new value, including deletion.
      const [session,conversation]=JSON.parse(key)
      const legacy=draftKey(conversation||session)
      if(localStorage.getItem(legacy)!==null)localStorage.removeItem(legacy)
      if(localStorage.getItem(legacy)===null){
        if(unsaved.delete(key))for(const notify of listeners)notify()
        return
      }
    }
  }catch(error){cause=storageCause(error)}
  const operation='composer.draft.write'
  unsaved.set(key,{text,issue:{intent:'composer',operation,cause,outcome:'unknown',
    attempts:[...previous?.issue.attempts.slice(-8)??[],{operation,result:'failed'}]}})
  for(const notify of listeners)notify()
}

export function fillComposer(target: Target, text: string, focus = true) {
  const key = composerKey(target)
  writeComposerDraft(key, text)
  displayDraft(key,text,focus)
}

/** Adds a mention to the end of the targeted session's draft. */
export function appendToComposer(target: Target, text: string) {
  const draft = readComposerDraft(target)
  fillComposer(target, draft && !/\s$/.test(draft) ? `${draft} ${text} ` : `${draft}${text} `)
}

// A snippet must not migrate, clear or replace the original draft just to inspect it.
function peekDraft(target:Target){
  return localStorage.getItem(draftKey(composerKey(target)))??
    localStorage.getItem(draftKey(target.conversationId??sessionKey(target)))??''
}

export type SnippetAttempt={key:string;block:string;before?:string;after?:string}
type SnippetResult={
  status:'confirmed'|'unknown'|'changed'|'failed'
  cause:string
  operation:'composer.draft.read'|'composer.draft.write'
  attempt:SnippetAttempt
}

function storageCause(error:unknown){
  const name=error instanceof Error?error.name:''
  if(name==='QuotaExceededError')return 'ENOSPC'
  if(name==='SecurityError'||name==='NotAllowedError')return 'EACCES'
  return 'unknown'
}

export function insertSnippet(target:Target,block:string,previous?:SnippetAttempt):SnippetResult{
  const key=composerKey(target)
  const attempt=previous??{key,block}
  const result=(status:SnippetResult['status'],cause:string,operation:SnippetResult['operation']):SnippetResult=>
    ({status,cause,operation,attempt})
  if(!target.conversationId||!target.sessionId||attempt.key!==key||attempt.block!==block||!block.trim())
    return result('changed','invalidConversationTarget','composer.draft.read')
  const pending=unsaved.get(key)
  if(pending)return result('failed',pending.issue.cause,'composer.draft.write')
  let cause='invalidResponse'
  if(!previous){
    try{attempt.before=peekDraft(target)}
    catch(error){return result('failed',storageCause(error),'composer.draft.read')}
    attempt.after=sending.has(key)||!attempt.before?block:`${attempt.before}\n\n${block}`
    try{persistDraft(key,attempt.after)}
    catch(error){cause=storageCause(error)}
  }
  // Always read back. A failed response does not prove that setItem failed.
  let current:string
  try{current=peekDraft(target)}
  catch(error){return result('unknown',storageCause(error),'composer.draft.write')}
  if(current===attempt.after){
    sending.delete(key)
    displayDraft(key,current,true)
    return result('confirmed','ok','composer.draft.write')
  }
  if(current===attempt.before)return result('failed',cause,'composer.draft.write')
  return result('changed','treeItemChanged','composer.draft.write')
}

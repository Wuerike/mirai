import {Textarea,Button,IconButton} from '../ui'
import {t} from '../settings/text'
import {useId,useLayoutEffect,useRef,useState,useSyncExternalStore,type KeyboardEvent} from 'react'
import {Icon} from '../Icon'
import type {QueueItem,Session} from '../navigation'
import {decodeSkillMentions} from './skillDraft'
import {composerFieldId,composerKey} from './composerTarget'
import {queueController,editConflict} from './queueRecovery'
import {QueueIssue} from './QueueIssue'
import {modeController} from './modeRecovery'
import {timelineCause} from './timelineRecovery'

function ImageCount({count}:{count:number}){
  const label=count===1?t('oneImage'):t('imageCount',count)
  return <span className="queue-images" title={label}><Icon name="image"/><span aria-hidden="true">{count}</span><span className="sr-only">{label}</span></span>
}

type Props={session:Session;connected:boolean;canExecute:boolean}

export function QueueCards(props:Props){
  return <Queue key={composerKey(props.session.target)} {...props}/>
}

function Queue({session,connected,canExecute}:Props){
  const [controller]=useState(()=>queueController(session.target,request=>window.mirai!.command(request)))
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot)
  const [mode]=useState(()=>modeController(session.target,request=>window.mirai!.command(request)))
  const access=useSyncExternalStore(mode.subscribe,mode.snapshot)
  const canDeliver=canExecute&&connected&&!access.busy&&!access.request&&!access.reconnect
  const [open,setOpen]=useState(true)
  const listId=useId()
  const editor=useRef<HTMLTextAreaElement>(null)
  const recovery=useRef<HTMLButtonElement>(null)
  const owner=useRef<HTMLElement>(null)
  const focus=useRef<'edit'|'review'|'action'|'cancel'|undefined>(undefined)
  const {items,paused,cause}=session.queue
  const {editing,busy,pending}=state
  const item=editing&&items.find(i=>i.id===editing.id)
  const conflict=editing&&!busy&&!pending?editConflict(editing,item):undefined
  const issue=state.issue?.outcome==='unknown'?state.issue:conflict??state.issue
  const gone=!!(editing&&(!item||item.sender)||state.gone)
  const locked=!!(busy||pending)
  const blocked=!!(locked||editing||issue)
  useLayoutEffect(()=>{
    if(!focus.current||busy)return
    const next=focus.current
    focus.current=undefined
    if(document.activeElement!==document.body&&document.activeElement!==recovery.current&&!owner.current?.contains(document.activeElement))return
    if(editing&&editor.current&&(next==='edit'||next==='review'&&issue?.outcome!=='unknown')){
      const el=editor.current
      el.focus()
      if(next==='edit')el.setSelectionRange(el.value.length,el.value.length)
      if(gone)el.select()
      el.closest('li')?.scrollIntoView({block:'nearest'})
      return
    }
    const alert=recovery.current
    const destination=alert??owner.current?.querySelector<HTMLButtonElement>('.queue-toggle')??document.getElementById(composerFieldId(session.key))
    destination?.focus({preventScroll:true})
    alert?.scrollIntoView({block:'nearest'})
  })
  if(!items.length&&!editing&&!busy&&!issue)return null
  function cancel(){
    if(locked)return
    focus.current='cancel'
    controller.cancel()
  }
  function save(){
    if(!connected||locked||issue)return
    focus.current='action'
    void controller.save(item)
  }
  function keyDown(event:KeyboardEvent<HTMLTextAreaElement>){
    if(event.nativeEvent.isComposing||event.keyCode===229)return
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel()}
    if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();if(!event.repeat)save()}
  }
  function review(){
    if(gone&&!pending&&editing){editor.current?.focus();editor.current?.select();return}
    focus.current='review'
    void controller.review(item)
  }
  const notice=issue&&<QueueIssue actionRef={recovery} issue={issue} recover={review} busy={busy} gone={gone}/>
  const form=editing&&<li key={editing.id} data-queue-id={editing.id} className="queue-row editing">
    <Textarea aria-label={t('editQueuedMessage')} ref={editor} value={editing.text} readOnly={locked}
      aria-invalid={issue?.cause==='theMessageCannotBeEmpty'} onChange={e=>controller.input(e.target.value)} onKeyDown={keyDown}/>
    {issue?.outcome==='changed'&&item&&!gone&&<p className="queue-current">{t('queueCurrentText',decodeSkillMentions(item.text).text)}</p>}
    {notice}
    <span className="queue-edit-actions" data-density="header">
      <Button variant="ghost" disabled={locked} onClick={cancel}>{t('cancel')}</Button>
      <Button variant="primary" disabled={!connected||locked||!!issue} onClick={save}>{t('save')}</Button>
    </span>
  </li>
  function start(item:QueueItem){
    focus.current='edit'
    controller.start(item)
  }
  function row(item:QueueItem){
    const text=decodeSkillMentions(item.text).text
    if(editing?.id===item.id)return form
    return <li key={item.id} data-queue-id={item.id} className="queue-row">
      {item.sender
        ?<span className="queue-text" title={text}><strong>{t('sessionMessageFrom',item.sender.title)}</strong>{' '}{text.replace(/\s+/g,' ').trim()}</span>
        :<button type="button" className="queue-text" title={text} disabled={blocked} onClick={()=>start(item)}>
          {text.replace(/\s+/g,' ').trim()||t('image')}</button>}
      {!!item.attachments.length&&<ImageCount count={item.attachments.length}/>}
      <span className="queue-actions">
        {!item.sender&&<>
          <IconButton icon="edit" label={t('edit')} title={t('edit')} disabled={blocked} onClick={()=>start(item)}/>
          <IconButton icon="send" label={t('sendNow')} title={t('sendNow')} disabled={blocked||!canDeliver}
            onClick={()=>{focus.current='action';void controller.act('chat.queue.sendNow',item)}}/>
        </>}
        <IconButton icon="x" label={t('remove')} title={t('remove')} disabled={blocked||!connected}
          onClick={()=>{focus.current='action';void controller.act('chat.queue.remove',item)}}/>
      </span>
    </li>
  }
  return <section ref={owner} className="queue" data-density="compact" aria-label={t('queue')}>
    <header className="queue-head">
      <button type="button" className="queue-toggle" aria-expanded={open} aria-controls={listId} onClick={()=>setOpen(!open)}>
        {items.length} {t('inQueue')}<Icon name="chevron"/></button>
      {paused&&<span className="queue-paused">{t('queuePaused')} <Button variant="ghost" disabled={blocked||!canDeliver}
        onClick={()=>{focus.current='action';void controller.resume(items)}}>{t('resume')}</Button></span>}
    </header>
    {open&&<ul className="queue-list" id={listId}>
      {items.map(row)}
      {editing&&!item&&form}
    </ul>}
    {!editing&&notice}
    {!editing&&!issue&&!busy&&paused&&cause&&<QueueIssue issue={{intent:'queue',operation:'chat.queue.resume',
      cause:timelineCause({code:cause}),outcome:'unchanged',attempts:[{operation:'chat.queue.resume',result:'failed'}]}} recover={()=>{
      setOpen(true)
      const destination=owner.current?.querySelector<HTMLButtonElement>('button.queue-text:enabled, .queue-paused button:enabled')
      destination?.focus()
    }}/>}
    {busy&&!issue&&<span role="status" className="sr-only">{t('loading')}</span>}
  </section>
}

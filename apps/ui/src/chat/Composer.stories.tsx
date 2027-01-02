import {ResponseIssue} from './ResponseIssue'
import {HandoffIssue} from './HandoffIssue'
import {ModelIssue} from './ModelIssue'
import {ModeIssue} from './ModeIssue'
import {QueueIssue} from './QueueIssue'
import {MenuIssue} from './MenuIssue'
import {AttachmentIssue} from './AttachmentIssue'
import {ComposerIssue} from './ComposerIssue'
import {Composer} from './Composer'
import {fillComposer} from './composerTarget'
import {useState} from 'react'

export default {title:'Composições'}

const target={environmentId:'demo',sessionId:'long-draft',conversationId:'long-draft'}

export const RascunhoLongo={
  beforeEach({globals}:{globals:{locale:string}}){
    const line=globals.locale==='en'?'Line':'Linha'
    const lines=Array.from({length:40},(_,i)=>`${i%2?'- ':''}${line} ${i+1}`)
    fillComposer(target,lines.join('\n'),false)
    return ()=>fillComposer(target,'',false)
  },
  render:()=> <div className="conversation-body">
    <Composer connected={false} canExecute={false} failed={false} session={{
      key:target.sessionId,target,title:'Mirai',provider:'claude',cwd:'/workspace/mirai',
      accessMode:'ask-for-approval',running:false,events:[],tasks:[],queue:{items:[],paused:false},pendingRequests:[],
    }}/>
  </div>,
  play({canvasElement}:{canvasElement:HTMLElement}){
    const field=canvasElement.querySelector('textarea')
    if(!field)return
    field.focus()
    const at=field.value.indexOf(' 19\n')+3
    field.setSelectionRange(at,at)
    field.scrollTop=(field.scrollHeight-field.clientHeight)/2
  },
}

export function RecuperacaoDoCompositor(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <ComposerIssue issue={{intent:'composer',operation:'chat.send',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'chat.send',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeAnexos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<AttachmentIssue operation="chat.attachment" cause="imageNotFound" index={1} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSugestoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <MenuIssue operation="files.list" cause="EACCES" partial={true} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaFila(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<QueueIssue issue={{intent:'queue',operation:'chat.queue.edit',
      cause:'deliveryStateChanged',outcome:'changed',attempts:[]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoModo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ModeIssue current="ask-for-approval" requested="full-access"
      issue={{intent:'sessionMode',operation:'session.setAccessMode',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoModelo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ModelIssue
      issue={{intent:'modelPicker',operation:'chat.configure',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaTroca(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<HandoffIssue
      issue={{intent:'handoff',operation:'handoff.cancel',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeAprovacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ResponseIssue
      issue={{intent:'requestResponse',operation:'chat.respond',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDePerguntas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ResponseIssue question
      issue={{intent:'requestResponse',operation:'chat.respond',cause:'invalidAnswer',outcome:'unchanged',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

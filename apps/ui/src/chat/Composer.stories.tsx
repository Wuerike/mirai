import {ResponseIssue} from './ResponseIssue'
import {HandoffIssue} from './HandoffIssue'
import {ModelIssue} from './ModelIssue'
import {ModeIssue} from './ModeIssue'
import {QueueIssue} from './QueueIssue'
import {MenuIssue} from './MenuIssue'
import {AttachmentIssue} from './AttachmentIssue'
import {ComposerIssue} from './ComposerIssue'
import {useState} from 'react'

export default {title:'Composições'}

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

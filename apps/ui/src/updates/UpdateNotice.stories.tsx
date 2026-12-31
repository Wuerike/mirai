import {UpdateActionIssue} from './UpdateActionIssue'
import {UpdateCheckIssue} from './UpdateCheckIssue'
import {useState} from 'react'

export default {title:'Composições'}

export function RecuperacaoDasAtualizacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <UpdateCheckIssue issue={{intent:'updateCheck',operation:'mirai:updates:check',cause:'network',outcome:'unavailable',attempts:[{operation:'mirai:updates:check',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaInstalacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <UpdateActionIssue issue={{intent:'updateAction',operation:'mirai:updates:install',cause:'unknown',outcome:'unknown',attempts:[{operation:'mirai:updates:install',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

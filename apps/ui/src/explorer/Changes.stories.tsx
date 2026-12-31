import {ChecksIssue} from './ChecksIssue'
import {AdviceIssue} from '../chat/AdviceIssue'
import {StashRecovery} from '../files/StashRecovery'
import {ConflictIssue} from '../files/ConflictIssue'
import {BaseIssue} from './BaseIssue'
import {DiffIssue} from '../diff/DiffIssue'
import {ChangesIssue} from './ChangesIssue'
import {useState} from 'react'

export default {title:'Composições'}

export function RecuperacaoDoIndice(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.stage',intent:'changes',cause:'gitStage',outcome:'unknown',
        attempts:[{operation:'git.stage',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDoCommit(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.commit',intent:'changes',cause:'gitCommit',outcome:'unknown',
        attempts:[{operation:'git.commit',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDoRemotoDaAtividade(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.push',intent:'changes',cause:'gitPush',outcome:'unknown',
        attempts:[{operation:'git.push',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoDiff(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <DiffIssue stale issue={{operation:'worktree.diff',intent:'diff',cause:'gitRun',outcome:'unavailable',
        attempts:[{operation:'worktree.diff',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaPreviaDaBase(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">main</p>:
      <BaseIssue issue={{operation:'base.start',intent:'base',cause:'baseStale',outcome:'changed',
        attempts:[{operation:'base.start',result:'failed'},{operation:'base.pending',result:'ok'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoConflito(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ConflictIssue issue={{operation:'base.resolve',intent:'conflict',cause:'baseStale',outcome:'changed',
        attempts:[{operation:'base.resolve',result:'failed'},{operation:'base.pending',result:'ok'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaIntegracao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <StashRecovery op={{id:'sample',head:'before',branch:'branch',commit:'tip',label:'origin/main',stage:'recovery',
        stash:'f'.repeat(40),collisions:['src/config.ts'],stashAvailable:true}}
        refresh={()=>setReady(true)} preserve={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaAssistenciaEmConflitos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <AdviceIssue issue={{operation:'base.guide',intent:'advice',provider:'codex',cause:'providerUnavailable',outcome:'unavailable',
        attempts:[{operation:'base.guide',result:'failed'}]}} recover={()=>setReady(true)} manual={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDasVerificacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChecksIssue issue={{operation:'github.pr',intent:'checks',cause:'githubSignIn',outcome:'unavailable',
        attempts:[{operation:'github.pr',result:'failed'}]}} recover={()=>setReady(true)} project={()=>setReady(true)}/>}
  </section>
}

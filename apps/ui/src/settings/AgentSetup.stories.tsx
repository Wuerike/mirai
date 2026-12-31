import {LoginTerminalIssue} from './AgentSignIn'
import {AgentLoginIssue} from './AgentLoginIssue'
import {GuideCatalogError} from './GuideCatalogError'
import {guideCatalogFailure} from './guideCatalog'
import {GuideAccess} from './GuideAccess'
import {CatalogFailure} from './CatalogFailure'
import {catalogFailure} from './catalogRecovery'
import {DefaultModelCatalog} from './DefaultModelCatalog'
import {SubscriptionFooter} from '../SubscriptionFooter'
import type {AccessMode} from '@mirai/contracts'
import {useState} from 'react'
import {Icon} from '../Icon'
import {Button} from '../ui'
import {t} from './text'

export default {title:'Composições'}

export const RecuperacaoDasAssinaturas={
  parameters:{layout:'fullscreen'},
  beforeEach(){
    const previous=window.mirai
    const resetsAt=Date.now()+135000
    let codexReads=0,claudeReads=0
    window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>{
      const provider=request.payload.provider
      const stale=provider==='codex'&&++codexReads===1
      const percent=provider==='claude'?(++claudeReads===1?79:81):stale?81:22
      const summary={label:'5h',percent,resetsAt}
      if(provider==='copilot'){
        const balance={label:'Premium',value:0,unit:'requests'}
        return {subscription:{provider,status:'available',windows:[],balances:[balance],summary:balance,updatedAt:Date.now()}}
      }
      if(provider==='opencode')return {subscription:{provider,status:'unavailable'}}
      return {subscription:{provider,status:stale?'stale':'available',windows:[summary],balances:[],summary,
        updatedAt:Date.now()-(stale?600000:0)}}
    }}
    return ()=>{window.mirai=previous}
  },
  render:()=> <div style={{display:'grid',alignItems:'end',height:'calc(100dvh - 2 * var(--space-6))'}}>
    <SubscriptionFooter target={{environmentId:'demo'}} checking={false}
      inventory={{environmentId:'demo',generation:1,status:'checked',clients:[
        {id:'claude',status:'ready'},{id:'codex',status:'ready'},{id:'copilot',status:'ready'},
        {id:'opencode',status:'ready'},{id:'antigravity',status:'login'},
      ]}}/>
  </div>,
}

export function RecuperacaoDoGuia(){
  const [ready,setReady]=useState(false)
  return <div style={{display:'grid',height:480}}>
    <DefaultModelCatalog provider="copilot" models={[{provider:'copilot',value:'demo',displayName:'Demo',description:''}]}
      model="demo" effort="default" levels={ready?['low','high']:[]} loading={false} disabled={false}
      onModel={()=>setReady(false)} onEffort={()=>{}}
      recovery={!ready&&<CatalogFailure effort issue={catalogFailure('copilot',new Error())} retry={()=>setReady(true)}/>}/>
  </div>
}

export function RecuperacaoDoAcesso(){
  const [current,setCurrent]=useState<AccessMode>('full-access')
  const [requested,setRequested]=useState<AccessMode>()
  function recover(mode:AccessMode){
    setCurrent(mode)
    setRequested(undefined)
  }
  return <section className="first-use-content" data-guide-step="2">
    <GuideAccess current={current} requested={requested} choose={setRequested} accept={()=>recover(current)}
      retry={()=>recover(requested??current)} issue={requested&&{intent:'guideAccess',operation:'preferences:save',
        cause:'EACCES',outcome:'unchanged',attempts:[{operation:'preferences:save',result:'failed'}]}}/>
  </section>
}

export function RecuperacaoDosProjetosDoGuia(){
  const [ready,setReady]=useState(false)
  return <section className="first-use-content" data-guide-step="3">
    <p>{t(ready?'firstUseRegisteredHint':'firstUseProjectHint')}</p>
    <div className="first-use-project-scroll">
      {ready?<ul className="first-use-projects"><li><Icon name="check"/><strong>Portal</strong></li></ul>:
        <GuideCatalogError issue={guideCatalogFailure(Object.assign(Error(),{code:'EACCES'}))} retry={()=>setReady(true)}/>}
    </div>
  </section>
}

export function RecuperacaoDosAgentes(){
  const [blocked,setBlocked]=useState(true)
  return <section style={{maxWidth:540}}>
    <h2>Codex</h2>
    {blocked?<AgentLoginIssue issue={{intent:'agentLogin',provider:'codex',operation:'providers.login',
      outcome:'unavailable',cause:'operationInProgress',attempts:[{operation:'providers.login',result:'failed'}]}}
      recover={()=>setBlocked(false)} dismiss={()=>setBlocked(false)}/>:
      <Button data-sign-in onClick={()=>setBlocked(true)}>{t('agentSetupSignIn','Codex')}</Button>}
  </section>
}

export function RecuperacaoDoLogin(){
  const [complete,setComplete]=useState(false)
  return <section style={{maxWidth:540}}>
    <h2>Codex</h2>
    {complete?<p data-complete role="status">{t('agentSetupSignedIn')}</p>:
      <LoginTerminalIssue issue={{intent:'agentLogin',provider:'codex',operation:'providers.loginWrite',
        outcome:'unknown',cause:'serviceDisconnected',attempts:[{operation:'providers.loginWrite',result:'failed'}]}}
        recover={()=>setComplete(true)}/>}
  </section>
}

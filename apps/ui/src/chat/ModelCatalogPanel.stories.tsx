import {AgentPicker} from '../settings/SessionCatalog'
import {DefaultModelCatalog} from '../settings/DefaultModelCatalog'
import {providerNames, type EffortLevel, type ProviderName} from '@mirai/contracts'
import {modelFailure} from './modelRecovery'
import {RecoveryLayer, LoadingStatus, Button} from '../ui'
import {ModelCatalogPanel, type PickerSelection} from './ModelCatalogPanel'
import {useState} from 'react'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

const miniDescription=()=>locale()==='en'?'Quick edits, code reviews and small changes across multiple files':'Edições rápidas, revisão de código e pequenas mudanças em vários arquivos'

export function Catalogo(){
  const en=locale()==='en'
  const confirmed:PickerSelection={model:{provider:'codex',value:'mini',displayName:'Mini',description:miniDescription(),
    efforts:['low','medium','high'],defaultEffort:'medium'},effort:'medium'}
  const [selection,select]=useState(confirmed)
  const [checking,setChecking]=useState(true)
  return <div className="conversation-body" style={{maxWidth:800}}>
    <div style={{width:'var(--chat-panel-width)',marginInline:'auto'}}>
      <ModelCatalogPanel checkingAgents={checking} confirmed={confirmed} selection={selection}
        agents={[
          {id:'codex',label:'Codex',state:'ready',models:[confirmed.model]},
          {id:'claude',label:'Claude Code',state:'ready',models:[]},
          {id:'antigravity',label:'Google Antigravity',state:'ready',models:[]},
          {id:'copilot',label:'GitHub Copilot',state:'ready',models:[]},
          ...checking?[]:[{id:'opencode',label:'OpenCode',state:'ready' as const,models:[
            {provider:'opencode',value:'plain',displayName:'Plain',description:'',efforts:[]},
            {provider:'opencode',value:'fast',displayName:'Fast',description:'',efforts:['low' as const],defaultEffort:'low' as const},
          ]}],
        ]}
        onResetSelection={()=>select(confirmed)}
        onSelect={model=>select({model,effort:model.defaultEffort})} onEffort={effort=>select({...selection,effort})}
        onRetry={()=>setChecking(true)}
        action={<Button onClick={()=>setChecking(!checking)}>{checking?(en?'Finish detection':'Concluir detecção'):t('agentSetupDetectAgain')}</Button>}/>
    </div>
  </div>
}

export function CatalogoComFalhas(){
  const providers:ProviderName[]=['antigravity','codex','copilot','opencode']
  const [failed,setFailed]=useState(providers)
  const confirmed:PickerSelection={model:{provider:'codex',value:'mini',displayName:'Mini',description:miniDescription(),efforts:['low','high']}}
  const [selection,select]=useState(confirmed)
  return <div className="conversation-body" style={{maxWidth:800}}>
    <div className="model-catalog-menu" style={{position:'relative'}}>
      <RecoveryLayer localSource>
        <ModelCatalogPanel confirmed={confirmed} selection={selection} initialFilter="all"
          agents={providers.map(id=>{
            const code=id==='codex'?'codexCatalogAuth':id==='copilot'?'EACCES':'serviceDisconnected'
            const issue=failed.includes(id)?modelFailure(id,'chat.models',Object.assign(new Error(),{code})):undefined
            const cached=id==='codex'||id==='copilot'
            return {id,label:providerNames[id],issue,state:issue&&!cached?'error':'ready',
              message:issue?t('defaultModelCatalogError'):undefined,
              models:issue&&!cached?undefined:[{...confirmed.model,provider:id}]}
          })}
          onSelect={model=>select({model})} onEffort={effort=>select({...selection,effort})}
          onResetSelection={()=>select(confirmed)} onRetry={id=>setFailed(previous=>previous.filter(name=>name!==id))}
          action={<Button onClick={()=>setFailed(providers)}>{locale()==='en'?'Simulate failures':'Simular falhas'}</Button>}/>
      </RecoveryLayer>
    </div>
  </div>
}

export function CatalogoDePreferencias(){
  const [agent,setAgent]=useState<ProviderName>('codex')
  const [model,setModel]=useState('default')
  const [effort,setEffort]=useState<EffortLevel>('default')
  const levels:EffortLevel[]=model==='plain'||model==='pending'?[]:['low','medium','high']
  return <div style={{display:'grid',maxWidth:550,height:330}}>
    <AgentPicker current="codex" selected={agent} disabled={false} choose={setAgent}
      options={[{id:'codex',status:'ready'},{id:'claude',status:'login'},{id:'copilot',status:'failed'},{id:'opencode',status:'missing'}]}>
    {agent==='codex'?<DefaultModelCatalog provider="codex" version="1.0.0"  model={model} effort={effort} levels={levels} defaultName="Mini"
      models={[
        {provider:'codex',value:'mini',displayName:'Mini',description:miniDescription()},
        {provider:'codex',value:'plain',displayName:'Plain',description:''},
        {provider:'codex',value:'pending',displayName:'Pending',description:''},
      ]}
      effortStatus={model==='pending'&&<LoadingStatus label={t('defaultReasoningLoading')}/>}
      disabled={false} loading={false} onEffort={setEffort} onModel={value=>{
        setModel(value)
        if(value==='plain'||value==='pending')setEffort('default')
      }}/>:<div className="session-agent-detail">{agent==='claude'?<Button onClick={()=>setAgent('codex')}>{t('agentSignInShort')}</Button>:<p role="status">{t(agent==='copilot'?'agentSetupCheckFailed':'agentSetupMissing')}</p>}</div>}
    </AgentPicker>
  </div>
}

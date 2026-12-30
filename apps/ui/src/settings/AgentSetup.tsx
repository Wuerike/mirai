import {useRef} from 'react'
import {PickerAgentMark} from '../chat/ModelCatalogPanel'
import { Button, DialogFooter, Dialog } from '../ui'
import {appError,formatMessage,providerNames,type AgentClient,type ProviderName,type Target} from '@mirai/contracts'
import {useAgentLogin} from './useAgentLogin'
import {AgentLoginIssue,AgentDetectionIssue} from './AgentLoginIssue'
import {AgentSignIn,type AgentSignInHandle} from './AgentSignIn'
import {locale} from './locale'
import {t} from './text'
import type {useAgentInventory} from './useAgentInventory'

const providers=Object.keys(providerNames) as ProviderName[]
const labels:Record<AgentClient['status'],Parameters<typeof t>[0]>={
  missing:'agentSetupMissing',login:'agentSetupLoginPending',ready:'agentSetupAvailable',
  incompatible:'agentSetupIncompatible',failed:'agentSetupCheckFailed',
}

type SetupProps={target:Target;state:ReturnType<typeof useAgentInventory>}

export function AgentSetup({target,state,dismiss}:{target:Target;state:SetupProps['state'];dismiss:()=>void}){
  return <AgentSetupList target={target} state={state} dismiss={dismiss}/>
}

export function AgentSetupList({target,state,focused,dismiss}:Omit<SetupProps,'target'>&{target?:Target;focused?:ProviderName;dismiss?:()=>void}){
  const {inventory,checking}=state
  const login=useAgentLogin(target,inventory)
  const {signIn}=login
  const visible=focused?[focused]:providers
  const partial=!!inventory?.clients.some(client=>client.status==='ready')
  const list=<>
    {!target?<p role="status">{formatMessage(appError('environmentUnavailable').issue,locale())}</p>:checking?<p role="status">{t('agentSetupChecking')}</p>:
      !focused&&state.issue?<AgentDetectionIssue issue={state.issue} partial={partial}/>:
      state.error?<p role="status" data-agent-detection-error>{t('guideDetectionHint')}</p>:
      !focused&&!inventory?.clients.some(client=>client.status==='ready'||client.status==='login')&&<p role="status">{t('agentSetupEmpty')}</p>}
    <ul className="agent-setup-list" data-inventory-generation={inventory?.generation} aria-label={t(focused?'defaultAgent':'agentSetupTitle')}>
      {visible.map(provider=>{
        const name=providerNames[provider]
        const client=inventory?.clients.find(item=>item.id===provider)
        const status=client?.status??'missing'
        return <li key={provider} className="agent-setup-client" data-agent-provider={provider} data-agent-status={client?.status??(checking||!target?'checking':'missing')}>
          <div className="agent-setup-identity">
            <strong>{focused&&<PickerAgentMark provider={provider}/>} {name}</strong>
            {!checking&&!!client&&<p>{t(labels[status],name)}{client?.version&&' · '+client.version}</p>}
          </div>
          {status==='login'&&<Button aria-label={t('agentSetupSignIn',name)} disabled={!target||checking||login.busy||!!login.issue(provider)} onClick={()=>void login.start(provider)}>{focused?t('agentSignInShort'):t('agentSetupSignIn',name)}</Button>}
        </li>
      })}
    </ul>
    {!signIn&&visible.map(provider=>{
      const issue=login.issue(provider)
      return issue&&<AgentLoginIssue key={provider} issue={issue} recover={()=>void login.start(provider)}
        dismiss={()=>login.dismiss(provider)} busy={login.busy||checking||!target}/>
    })}
  </>
  const title=signIn?t('agentSetupSignIn',providerNames[signIn.provider]):t('agentSetupTitle')
  const terminal=useRef<AgentSignInHandle>(null)
  const close=()=>{if(signIn)terminal.current?.close();else dismiss?.()}
  const details=signIn&&target?<AgentSignIn ref={terminal} provider={signIn.provider} target={target} operationId={signIn.operationId} back={login.back}/>:null
  if(focused)return <>{list}{details&&<Dialog label={title} className="agent-setup" onClose={close}><h2>{title}</h2>{details}</Dialog>}</>
  return <Dialog label={title} className="agent-setup" onClose={close}>
    <h2>{title}</h2>
    {details??<>{list}<DialogFooter>
      <Button disabled={state.checking||login.busy} onClick={()=>void state.detect()}>{t('agentSetupDetectAgain')}</Button>
      <Button variant="primary" onClick={close}>{t(inventory?.clients.some(client=>client.status==='ready')?'agentSetupDone':'agentSetupContinue')}</Button>
    </DialogFooter></>}
  </Dialog>
}

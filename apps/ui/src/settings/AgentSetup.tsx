import {PickerAgentMark} from '../chat/ModelCatalogPanel'
import { Check, Button, DialogFooter, Dialog } from '../ui'
import {appError,command,formatMessage,providerNames,type AgentClient,type AgentInstallation,type ProviderName,type Target} from '@mirai/contracts'
import {useState} from 'react'
import {useAction} from '../ui/useAction'
import {AgentSignIn} from './AgentSignIn'
import {locale} from './locale'
import {t} from './text'
import type {useAgentInventory} from './useAgentInventory'

const providers=Object.keys(providerNames) as ProviderName[]
const labels:Record<AgentClient['status'],Parameters<typeof t>[0]>={
  missing:'agentSetupMissing',login:'agentSetupLoginPending',ready:'agentSetupAvailable',
  incompatible:'agentSetupIncompatible',failed:'agentSetupCheckFailed',
}

type SetupProps={target:Target;state:ReturnType<typeof useAgentInventory>}
type Selection={provider:ProviderName;disabled:boolean;choose:(provider:ProviderName)=>void;name?:string;preserveUnavailable?:boolean}

export function AgentSetup({target,state,dismiss}:{target:Target;state:SetupProps['state'];dismiss:()=>void}){
  return <AgentSetupList target={target} state={state} dismiss={dismiss}/>
}

export function AgentSetupList({target,state,selection,dismiss}:Omit<SetupProps,'target'>&{target?:Target;selection?:Selection;dismiss?:()=>void}){
  const {inventory,installations,checking,acceptInstallation}=state
  const [preview,setPreview]=useState<{provider:ProviderName;environment:string;destination:string}>()
  const [signIn,setSignIn]=useState<{provider:ProviderName;operationId:string}>()
  const install=useAction()

  async function review(provider:ProviderName){
    if(!target)return
    const info=await install.run(()=>window.mirai!.command(command('providers.installPreview',target,{provider})))
    if(info)setPreview({provider,environment:String(info.environment),destination:String(info.destination)})
  }
  async function confirm(provider:ProviderName){
    if(!target)return
    const result=await install.run(()=>window.mirai!.command(command('providers.install',target,{provider,confirmed:true})))
    if(!result)return
    acceptInstallation(result.installation as AgentInstallation)
    setPreview(undefined)
  }
  async function startSignIn(provider:ProviderName){
    if(!target)return
    const result=await install.run(()=>window.mirai!.command(command('providers.login',target,{provider})))
    if(typeof result?.operationId==='string')setSignIn({provider,operationId:result.operationId})
  }
  const error=install.error||(!selection?state.error:'')
  const list=<>
    {!target?<p role="status">{formatMessage(appError('environmentUnavailable').issue,locale())}</p>:checking?<p role="status">{t('agentSetupChecking')}</p>:
      inventory?.status==='failed'||state.error?<p role="status" data-agent-detection-error>{t('agentSetupDetectionFailed')} {selection&&state.error}</p>:
      !inventory?.clients.some(client=>client.status==='ready'||client.status==='login')&&<p role="status">{t('agentSetupEmpty')}</p>}
    <ul className={selection?'agent-selection-list':'agent-setup-list'} data-inventory-generation={inventory?.generation} aria-label={t(selection?'defaultAgent':'agentSetupTitle')}>
      {providers.map(provider=>{
        const name=providerNames[provider]
        const client=inventory?.clients.find(item=>item.id===provider)
        const operation=installations.find(item=>item.provider===provider)
        const installing=operation?.status==='installing'
        const status=client?.status??'missing'
        const ready=status==='ready'
        const installLabel=t(operation?.status==='failed'?'agentSetupRetryInstall':'agentSetupInstall',name)
        return <li key={provider} className="agent-setup-client" data-agent-provider={provider} data-agent-status={client?.status??(checking||!target?'checking':'missing')}>
          <div className="agent-setup-identity">
            {selection?<label className="agent-selection-choice">
              <Check type="radio" name={selection.name??"first-use-agent"} aria-label={name} value={provider} checked={(ready||selection.preserveUnavailable===true)&&selection.provider===provider} disabled={!target||!ready||selection.disabled} onChange={()=>selection.choose(provider)}/>
              <PickerAgentMark provider={provider}/>
              <strong>{name}</strong>
            </label>:<strong>{name}</strong>}
            {!checking&&!installing&&!selection&&<p>{t(labels[status],name)}{client?.version&&' · '+client.version}</p>}
            {installing&&<p role="status">{t('agentSetupInstalling',name)}</p>}
            {operation?.status==='failed'&&!ready&&operation.issue&&<p role="alert">{formatMessage(operation.issue,locale())}</p>}
          </div>
          <div className="agent-setup-actions" data-density={selection?'compact':undefined}>
            {selection&&!checking&&!installing&&ready&&client?.version&&<small className="agent-version" title={client.version}>{client.version}</small>}
            {status==='login'&&!installing&&<Button aria-label={t('agentSetupSignIn',name)} disabled={!target||install.busy} onClick={()=>void startSignIn(provider)}>{selection?t('agentSignInShort'):t('agentSetupSignIn',name)}</Button>}
            {!ready&&status!=='login'&&<Button data-install-agent={provider} aria-label={installLabel} disabled={!target||checking||installing||install.busy} onClick={()=>void review(provider)}>{selection?t('agentInstallShort'):installLabel}</Button>}
            {installing&&target&&<Button disabled={install.busy} onClick={()=>void install.run(()=>window.mirai!.command(command('providers.cancelInstall',target,{provider,operationId:operation.operationId})))}>{t('agentSetupCancelInstall')}</Button>}
          </div>
        </li>
      })}
    </ul>
    {error&&!preview&&!signIn&&<p role="alert">{error}</p>}
  </>
  const title=preview?t('agentSetupConfirm',providerNames[preview.provider]):signIn?t('agentSetupSignIn',providerNames[signIn.provider]):t('agentSetupTitle')
  const close=()=>{if(preview)setPreview(undefined);else if(signIn)setSignIn(undefined);else dismiss?.()}
  const details=preview?<>
      <p>{t('installEnvironment',preview.environment)}</p>
      <p>{t('installFolder')} <code style={{overflowWrap:'anywhere',userSelect:'text'}}>{preview.destination}</code></p>
      {install.error&&<p role="alert">{install.error}</p>}
      <DialogFooter><Button onClick={close}>{t('cancel')}</Button><Button variant="primary" disabled={install.busy} onClick={()=>void confirm(preview.provider)}>{t('agentSetupInstall',providerNames[preview.provider])}</Button></DialogFooter>
    </>:signIn&&target?<AgentSignIn target={target} operationId={signIn.operationId} back={close}/>:null
  if(selection)return <>{list}{details&&<Dialog label={title} className="agent-setup" onClose={close}><h2>{title}</h2>{details}</Dialog>}</>
  return <Dialog label={title} className="agent-setup" onClose={close}>
    <h2>{title}</h2>
    {details??<>{list}<DialogFooter>
      <Button disabled={state.checking} onClick={()=>void state.detect()}>{t('agentSetupDetectAgain')}</Button>
      <Button variant="primary" onClick={close}>{t(inventory?.clients.some(client=>client.status==='ready')?'agentSetupDone':'agentSetupContinue')}</Button>
    </DialogFooter></>}
  </Dialog>
}

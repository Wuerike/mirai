import {command,formatMessage,providerNames,type AgentClient,type AgentInstallation,type ProviderName,type Target} from '@mirai/contracts'
import {useState} from 'react'
import {Dialog} from '../ui/Dialog'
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

export function AgentSetup({target,state,dismiss}:{target:Target;state:ReturnType<typeof useAgentInventory>;dismiss:()=>void}){
  const {inventory,installations,checking,detect,acceptInstallation}=state
  const [preview,setPreview]=useState<{environment:string;destination:string}>()
  const [selected,select]=useState<ProviderName>()
  const [signIn,setSignIn]=useState<{provider:ProviderName;operationId:string}>()
  const install=useAction()

  function close(){
    if(selected){select(undefined);return}
    if(signIn){setSignIn(undefined);return}
    dismiss()
  }

  async function review(provider:ProviderName){
    const info=await install.run(()=>window.mirai!.command(command('providers.installPreview',target,{provider})))
    if(!info)return
    setPreview({environment:String(info.environment),destination:String(info.destination)})
    select(provider)
  }
  async function confirm(provider:ProviderName){
    const result=await install.run(()=>window.mirai!.command(command('providers.install',target,{provider,confirmed:true})))
    if(!result)return
    const entry=result.installation as AgentInstallation
    acceptInstallation(entry)
    select(undefined)
  }

  async function startSignIn(provider:ProviderName){
    const result=await install.run(()=>window.mirai!.command(command('providers.login',target,{provider})))
    if(typeof result?.operationId==='string')setSignIn({provider,operationId:result.operationId})
  }

  const available=inventory?.clients.some(client=>client.status==='ready')
  const error=install.error||state.error
  const title=signIn?t('agentSetupSignIn',providerNames[signIn.provider]):
    selected?t('agentSetupConfirm',providerNames[selected]):t('agentSetupTitle')
  return <Dialog label={title} className="agent-setup" onClose={close}>
    <h2>{title}</h2>
    {signIn?<AgentSignIn target={target} operationId={signIn.operationId} back={()=>setSignIn(undefined)}/>:
      selected?<>
        <p>{t('installEnvironment',preview?.environment)}</p>
        <p>{t('installFolder')} <code style={{overflowWrap:'anywhere',userSelect:'text'}}>{preview?.destination}</code></p>
        <div className="dialog-actions">
        <button type="button" onClick={()=>select(undefined)}>{t('cancel')}</button>
        <button type="button" className="primary" disabled={install.busy} onClick={()=>void confirm(selected)}>{t('agentSetupInstall',providerNames[selected])}</button>
      </div></>:<>
        {checking?<p role="status">{t('agentSetupChecking')}</p>:
          inventory?.status==='failed'||state.error?<p role="alert">{t('agentSetupDetectionFailed')}</p>:
          !inventory?.clients.some(client=>client.status==='ready'||client.status==='login')&&<p role="status">{t('agentSetupEmpty')}</p>}
        <ul className="agent-setup-list">
          {providers.map(provider=>{
            const name=providerNames[provider]
            const client=inventory?.clients.find(item=>item.id===provider)
            const operation=installations.find(item=>item.provider===provider)
            const installing=operation?.status==='installing'
            const status=client?.status??'missing'
            return <li key={provider} className="agent-setup-client">
              <div>
                <strong>{name}</strong>
                {!checking&&!installing&&<p>{t(labels[status],name)}{client?.version&&' · '+client.version}</p>}
                {installing&&<p role="status">{t('agentSetupInstalling',name)}</p>}
                {operation?.status==='failed'&&status!=='ready'&&operation.issue&&
                  <p role="alert">{formatMessage(operation.issue,locale())}</p>}
              </div>
              <div className="agent-setup-actions">
                {status==='login'&&!installing&&<button type="button" disabled={install.busy}
                  onClick={()=>void startSignIn(provider)}>{t('agentSetupSignIn',name)}</button>}
                {status!=='ready'&&status!=='login'&&<button type="button" data-install-agent={provider}
                  disabled={checking||installing||install.busy} onClick={()=>void review(provider)}>
                  {t(operation?.status==='failed'?'agentSetupRetryInstall':'agentSetupInstall',name)}</button>}
                {installing&&<button type="button" disabled={install.busy} onClick={()=>void install.run(()=>window.mirai!.command(
                  command('providers.cancelInstall',target,{provider,operationId:operation.operationId})))}>
                  {t('agentSetupCancelInstall')}</button>}
              </div>
            </li>
          })}
        </ul>
        <div className="dialog-actions">
          <button type="button" disabled={checking} onClick={()=>void detect()}>{t('agentSetupDetectAgain')}</button>
          <button type="button" className="primary" onClick={close}>{t(available?'agentSetupDone':'agentSetupContinue')}</button>
        </div>
      </>}
    {error&&<p role="alert">{error}</p>}
  </Dialog>
}

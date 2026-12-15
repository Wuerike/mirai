import {command,formatMessage,providerNames,type AgentClient,type AgentInstallation,type AgentInventoryState,type ProviderName,type Target} from '@mirai/contracts'
import {useEffect,useState} from 'react'
import {Dialog} from '../ui/Dialog'
import {useAction} from '../ui/useAction'
import {AgentSignIn} from './AgentSignIn'
import {locale} from './locale'
import {t} from './text'

const providers=Object.keys(providerNames) as ProviderName[]
const labels:Record<AgentClient['status'],Parameters<typeof t>[0]>={
  missing:'agentSetupMissing',login:'agentSetupLoginPending',ready:'agentSetupAvailable',
  incompatible:'agentSetupIncompatible',failed:'agentSetupCheckFailed',
}

export function AgentSetup({target}:{target:Target}){
  const [inventory,setInventory]=useState<AgentInventoryState>()
  const [installations,setInstallations]=useState<AgentInstallation[]>([])
  const [open,setOpen]=useState(false)
  const [selected,select]=useState<ProviderName>()
  const [signIn,setSignIn]=useState<{provider:ProviderName;operationId:string}>()
  const detect=useAction(),install=useAction()
  const {run:runDetect}=detect
  const {environmentId,workspaceId}=target
  const scope={environmentId,...workspaceId&&{workspaceId}}

  useEffect(()=>{
    let active=true
    void runDetect(()=>window.mirai!.command(command('providers.detect',{environmentId,...workspaceId&&{workspaceId}}))).then(reply=>{
      if(!active||!reply)return
      const snapshot=reply.inventory as AgentInventoryState
      setInventory(snapshot)
      if(!snapshot.clients.some(client=>client.status==='ready')&&!localStorage.getItem('mirai:agent-setup:'+snapshot.environmentId))setOpen(true)
    })
    return ()=>{active=false}
  },[environmentId,workspaceId,runDetect])

  useEffect(()=>{
    if(!open)return
    let active=true,timer:ReturnType<typeof setTimeout>
    const scope={environmentId,...workspaceId&&{workspaceId}}
    async function refresh(){
      try{
        const reply=await window.mirai!.command(command('providers.status',scope))
        if(!active)return
        const snapshot=reply.inventory as AgentInventoryState|null
        if(snapshot)setInventory(current=>current&&current.generation>snapshot.generation?current:snapshot)
        setInstallations(reply.installations as AgentInstallation[])
      }catch{}
      if(active)timer=setTimeout(()=>void refresh(),260)
    }
    void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[environmentId,workspaceId,open])

  function close(){
    if(selected){select(undefined);return}
    if(signIn){setSignIn(undefined);return}
    if(inventory)localStorage.setItem('mirai:agent-setup:'+inventory.environmentId,'continued')
    setOpen(false)
  }

  async function checkAgain(){
    const reply=await detect.run(()=>window.mirai!.command(command('providers.detect',scope)))
    if(reply)setInventory(reply.inventory as AgentInventoryState)
  }

  async function confirm(provider:ProviderName){
    const result=await install.run(()=>window.mirai!.command(command('providers.install',scope,{provider,confirmed:true})))
    if(!result)return
    const entry=result.installation as AgentInstallation
    setInstallations(current=>[...current.filter(item=>item.provider!==provider),entry])
    select(undefined)
  }

  async function startSignIn(provider:ProviderName){
    const result=await install.run(()=>window.mirai!.command(command('providers.login',scope,{provider})))
    if(typeof result?.operationId==='string')setSignIn({provider,operationId:result.operationId})
  }

  if(!open)return null
  const available=inventory?.clients.some(client=>client.status==='ready')
  const checking=detect.busy||inventory?.status==='checking'
  const error=install.error||detect.error
  const title=signIn?t('agentSetupSignIn',providerNames[signIn.provider]):
    selected?t('agentSetupConfirm',providerNames[selected]):t('agentSetupTitle')
  return <Dialog label={title} className="agent-setup" onClose={close}>
    <h2>{title}</h2>
    {signIn?<AgentSignIn target={scope} operationId={signIn.operationId} back={()=>setSignIn(undefined)}/>:
      selected?<div className="dialog-actions">
        <button type="button" onClick={()=>select(undefined)}>{t('cancel')}</button>
        <button type="button" className="primary" disabled={install.busy} onClick={()=>void confirm(selected)}>{t('agentSetupConfirmInstall')}</button>
      </div>:<>
        {checking?<p role="status">{t('agentSetupChecking')}</p>:
          inventory?.status==='failed'?<p role="alert">{t('agentSetupDetectionFailed')}</p>:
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
                  disabled={checking||installing||install.busy} onClick={()=>select(provider)}>
                  {t(operation?.status==='failed'?'agentSetupRetryInstall':'agentSetupInstall',name)}</button>}
                {installing&&<button type="button" disabled={install.busy} onClick={()=>void install.run(()=>window.mirai!.command(
                  command('providers.cancelInstall',scope,{provider,operationId:operation.operationId})))}>
                  {t('agentSetupCancelInstall')}</button>}
              </div>
            </li>
          })}
        </ul>
        <div className="dialog-actions">
          <button type="button" disabled={checking} onClick={()=>void checkAgain()}>{t('agentSetupDetectAgain')}</button>
          <button type="button" className="primary" onClick={close}>{t(available?'agentSetupDone':'agentSetupContinue')}</button>
        </div>
      </>}
    {error&&<p role="alert">{error}</p>}
  </Dialog>
}

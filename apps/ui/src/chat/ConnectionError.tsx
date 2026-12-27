import {command,providerNames,type WorkspaceTab} from '@mirai/contracts'
import {useState} from 'react'
import {Icon} from '../Icon'
import type {Session} from '../navigation'
import {useCreateSession} from '../sessions/SessionActions'
import {AgentSignIn} from '../settings/AgentSignIn'
import {t} from '../settings/text'
import {Button,Dialog,Notice} from '../ui'
import {useAction} from '../ui/useAction'

type Props={
  session:Pick<Session,'target'|'provider'|'failureCode'>
  failure:string; error:string; busy:boolean; connected:boolean; canExecute:boolean
  reconnect:()=>void; open:(item:WorkspaceTab)=>void
}

export function ConnectionError({session,failure,error,busy,connected,canExecute,reconnect,open}:Props){
  const [copied,setCopied]=useState(false)
  const [login,setLogin]=useState<string>()
  const action=useAction()
  const {environmentId,workspaceId}=session.target
  const scope={environmentId,workspaceId}
  const createSession=useCreateSession(scope)
  const provider=session.provider??'claude'
  const agent=providerNames[provider]
  const code=session.failureCode
  const auth=code==='codexRequiresSignInRunCodexLoginIn'
  const history=code==='codexHistoryUnavailable'
  const disabled=!connected||busy||action.busy
  const hint=history?t('codexHistoryHint'):code==='codexAdapterStartup'?t('codexStartupHint'):
    code==='codexOpenFailed'?t('codexConnectionHint'):
    agent+t(auth||/login|sign[ -]?in|authenticat|autentica/i.test(failure)?'signInRequiredSuffix':'providerUnavailableSuffix')
  async function signIn(){
    const result=await action.run(()=>window.mirai!.command(command('providers.login',scope,{provider})))
    if(typeof result?.operationId==='string')setLogin(result.operationId)
  }
  const dismiss=()=>setLogin(undefined)
  return <>
    <Notice tone="warn" className="connection-error" role="alert" label={t('connectionFailurePrefix')+agent} actions={<>
      {auth&&<Button variant="primary" disabled={disabled} onClick={()=>void signIn()}>{t('agentSetupSignIn',agent)}</Button>}
      <Button variant={auth?'ghost':'primary'} disabled={disabled||!canExecute} onClick={reconnect}>
        <Icon name="refresh"/>{busy?t('reconnecting'):t('reconnect')}
      </Button>
      {history&&<Button disabled={disabled} onClick={()=>void action.run(async()=>open({kind:'session',target:await createSession()}))}>
        {t('newSession')}
      </Button>}
    </>}>
      <h2 className="notice-title"><Icon name="alert"/>{t('couldNotConnectPrefix')} {agent}</h2>
      <p>{hint} {t('savedConversationHint')}</p>
      <details><summary>{t('errorDetails')}</summary>
        <pre>{failure}</pre>
        <Button size="sm" variant="ghost" onClick={()=>void navigator.clipboard.writeText(failure).then(()=>setCopied(true))}>
          <Icon name={copied?'check':'copy'}/>{copied?t('copied'):t('copy')}
        </Button>
      </details>
      {action.error&&<p className="attention-text">{action.error}</p>}
      {error&&error!==failure&&<p className="attention-text">{t('theRetryAlsoFailed')} {error}</p>}
    </Notice>
    {login&&<Dialog label={t('agentSetupSignIn',agent)} className="agent-setup" onClose={dismiss}>
      <h2>{t('agentSetupSignIn',agent)}</h2>
      <AgentSignIn target={scope} operationId={login} back={dismiss}/>
    </Dialog>}
  </>
}

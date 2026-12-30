import {useId, useRef,useState,useSyncExternalStore} from 'react'
import {t} from './settings/text'
import {Button,IconButton,Notice} from './ui'
import {Details} from './tabs/TabRecoveryNotice'
import {clearWindowIssue,retryWindowIssue,subscribeWindowIssues,windowIssues,type WindowIssue} from './windowRecovery'

function message({operation,cause,outcome}:WindowIssue){
  if(operation==='navigation.select' && outcome==='unknown')return t('windowSelectionUnknown')
  if(cause==='unknownWindow')return t('windowUnavailable')
  switch(operation){
    case 'preferences:firstUse':return t('startupGuideRead')
    case 'preferences:finishFirstUse':return t('startupGuideSave')
    case 'preferences:defaults':return t('startupDefaults')
    case 'catalog.monaco':case 'catalog.markdown':return t('startupCatalog')
    case 'navigation.select':return t(cause==='unknownActivity'?'windowActivityMissing':'windowSelectionFailed')
    case 'preferences:open':return t('windowReadProfile')
    case 'navigation.width.read':return t('windowReadNavWidth')
    case 'explorer.width.read':return t('windowReadExplorerWidth')
    case 'navigation.width':return t('windowSaveNavWidth')
    case 'explorer.width':return t('windowSaveExplorerWidth')
    case 'mirai:menuBindings':return t('windowReadMenu')
    case 'mirai:menuFocus':return t('windowMenuFocus')
    case 'mirai:menuKeys':return t('windowMenuKeys')
    case 'mirai:runMenuCommand':return t('windowMenuCommand')
    case 'mirai:setLocale':return t('guideMenuLanguage')
    case 'mirai:titleBarColors':return t('windowColors')
  }
}

function WindowItem({issue}:{issue:WindowIssue}){
  const [details,show]=useState(false)
  const [busy,setBusy]=useState(false)
  const verify=issue.operation==='navigation.select' && issue.outcome==='unknown'
  return <div data-operation={issue.operation}>
    <Notice tone="error" actions={<>
      {issue.retry&&<Button loading={busy} onClick={()=>{
        setBusy(true)
        void retryWindowIssue(issue).finally(()=>setBusy(false))
      }}>{t(verify?'windowVerify':'tryAgain')}</Button>}
      <Button variant="ghost" data-recovery-action="details" disabled={busy} onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {!verify&&<Button variant="ghost" data-recovery-action="accept" disabled={busy} onClick={()=>clearWindowIssue(issue.operation)}>{t('dismiss')}</Button>}
    </>}>
      <div role="status">{message(issue)}</div>
      {details&&<Details issue={issue} close={()=>show(false)}/>}
    </Notice>
  </div>
}

export function WindowRecoveryNotice(){
  const issues=useSyncExternalStore(subscribeWindowIssues,windowIssues)
  const [hidden,hide]=useState<number>()
  const panelId=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const latest=issues.at(-1)?.id
  if(!latest)return null
  const expanded=hidden!==latest
  return <div className="window-recovery">
    <IconButton icon="errorOctagon" aria-controls={expanded?panelId:undefined} label={t('windowIssues')} aria-expanded={expanded} ref={trigger}
      onClick={()=>hide(expanded?latest:undefined)}/>
    {expanded&&<section id={panelId} className="window-issues" aria-label={t('windowIssues')} data-density="compact" onKeyDown={event=>{
      if(event.key==='Escape'&&!event.defaultPrevented&&!event.nativeEvent.isComposing&&!event.currentTarget.querySelector('dialog')){
        event.preventDefault()
        event.stopPropagation()
        hide(latest)
        trigger.current?.focus()
      }
    }}>
      {issues.map(issue=><WindowItem key={issue.id} issue={issue}/>)}
    </section>}
  </div>
}

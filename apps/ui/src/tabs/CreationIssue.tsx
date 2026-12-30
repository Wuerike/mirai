import {createContext,useContext,useState} from 'react'
import {t} from '../settings/text'
import {Button,Notice,Recovery} from '../ui'
import {Details} from './TabRecoveryNotice'
import {creationMessage,type useTabCreation} from './useTabCreation'

export const SessionSettingsAction=createContext<((field:'model'|'effort')=>void)|undefined>(undefined)

export function CreationIssue({creation,activity,connected=true}:{
  creation:ReturnType<typeof useTabCreation>;activity?:string;connected?:boolean
}){
  const [details,show]=useState(false)
  const settings=useContext(SessionSettingsAction)
  const {issue,busy,verify,refresh}=creation
  if(!issue)return null
  const checking=issue.outcome==='unknown'
  return <Recovery>
    <Notice className="tab-creation-error" tone={checking?'warn':'error'} title={activity} actions={<>
      {checking?<Button loading={busy} disabled={!connected} onClick={()=>void verify()}>{t('newTabCheck')}</Button>:
        <Button onClick={refresh}>{t('dismiss')}</Button>}
      {!checking&&settings&&(issue.cause==='invalidEffort'||issue.cause==='invalidModel')&&
        <Button onClick={()=>{refresh();settings(issue.cause==='invalidEffort'?'effort':'model')}}>{t(issue.cause==='invalidEffort'?'chooseSessionEffort':'chooseSessionModel')}</Button>}
      <Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="alert">{creationMessage(issue)}</p>
      {details&&<Details issue={issue} close={()=>show(false)}/>}
    </Notice>
  </Recovery>
}

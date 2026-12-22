import { Check, Button } from '../ui'
import {useState} from 'react'
import {t} from './text'
import {resolveConflict,useProfile,type PreferenceScope,type Conflict} from './profile'
import {mergeDocuments} from '../../../../packages/contracts/src/merge'
export function PreferenceConflicts({scope}:{scope:PreferenceScope}){
 const {conflicts}=useProfile(),conflict=conflicts[scope]
 return conflict?<ConflictChoices key={JSON.stringify(conflict)} scope={scope} conflict={conflict}/>:null
}
function ConflictChoices({scope,conflict:c}:{scope:PreferenceScope;conflict:Conflict}){
 const [choices,setChoices]=useState<Record<string,boolean>>({})
 const conflicts=mergeDocuments(c.doc,c.base,c.next,c.disk).conflicts
 return <section className="field-group" role="alert">
  <h3>{t('simultaneousEdit')}</h3>
  {conflicts.map(item=><fieldset key={item.id}><legend>{item.id}</legend>
   {([['previousSetting',item.before],['keepMirai',item.local],['fileSetting',item.disk]] as const).map(([label,value])=><p key={label}>{t(label)} · {JSON.stringify(value)??'—'}</p>)}
   <label><Check type="radio" name={item.id} checked={choices[item.id]===true} onChange={()=>setChoices({...choices,[item.id]:true})}/>{t('keepMirai')}</label>
   <label><Check type="radio" name={item.id} checked={choices[item.id]===false} onChange={()=>setChoices({...choices,[item.id]:false})}/>{t('useDisk')}</label>
  </fieldset>)}
  <Button disabled={conflicts.some(item=>!Object.hasOwn(choices,item.id))} onClick={()=>void resolveConflict(scope,choices)}>{t('apply')}</Button>
 </section>
}

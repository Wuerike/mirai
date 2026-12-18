import {useState} from 'react'
import {t} from './text'
import {resolveConflict,useProfile} from './profile'
import {mergeDocuments} from '../../../../packages/contracts/src/merge'
export function PreferenceConflicts(){
 const {conflict}=useProfile()
 return conflict?<ConflictChoices key={JSON.stringify(conflict)} conflict={conflict}/>:null
}
function ConflictChoices({conflict:c}:{conflict:NonNullable<ReturnType<typeof useProfile>['conflict']>}){
 const [choices,setChoices]=useState<Record<string,boolean>>({})
 const conflicts=mergeDocuments(c.doc,c.base,c.next,c.disk).conflicts
 return <section className="field-group" role="alert">
  <h3>{t('simultaneousEdit')}</h3>
  {conflicts.map(item=><fieldset key={item.id}><legend>{item.id}</legend>
   {([['previousSetting',item.before],['keepMirai',item.local],['fileSetting',item.disk]] as const).map(([label,value])=><p key={label}>{t(label)} · {JSON.stringify(value)??'—'}</p>)}
   <label><input type="radio" name={item.id} checked={choices[item.id]===true} onChange={()=>setChoices({...choices,[item.id]:true})}/>{t('keepMirai')}</label>
   <label><input type="radio" name={item.id} checked={choices[item.id]===false} onChange={()=>setChoices({...choices,[item.id]:false})}/>{t('useDisk')}</label>
  </fieldset>)}
  <button type="button" disabled={conflicts.some(item=>!Object.hasOwn(choices,item.id))} onClick={()=>void resolveConflict(choices)}>{t('apply')}</button>
 </section>
}

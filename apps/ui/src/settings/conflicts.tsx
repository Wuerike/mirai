import {t} from './text'
import {resolveConflict,useProfile} from './profile'
import {readConfig} from '../../../../packages/contracts/src/jsonc'
export function PreferenceConflicts(){
 const {conflict:c}=useProfile()
 if(!c)return null
 return <section className="field-group" role="alert">
  <h3>{t('simultaneousEdit')}</h3>
  {c.fields.map(k=><div key={k}><strong>{k}</strong>
   {[c.base,c.next,c.disk].map((text,i)=>{
    const data=readConfig(text,c.doc==='keys') as Record<string,unknown>
    return <p key={['base','local','disk'][i]}>{[t('previousSetting'),'Mirai',t('fileSetting')][i]} · {JSON.stringify(k==='keybindings.json'?data:data[k])??'—'}</p>
   })}</div>)}
  <button type="button" onClick={()=>void resolveConflict(true)}>{t('keepMirai')}</button>
  <button type="button" onClick={()=>void resolveConflict(false)}>{t('useDisk')}</button>
 </section>
}

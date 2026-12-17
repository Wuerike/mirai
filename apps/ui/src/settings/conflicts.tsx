import {resolveConflict,useProfile} from './profile'
import {readConfig} from '../../../../packages/contracts/src/jsonc'
export function PreferenceConflicts(){
 const {conflict:c}=useProfile()
 if(!c)return null
 return <section className="field-group" role="alert">
  <h3>Alteração simultânea</h3>
  {c.fields.map(k=><div key={k}><strong>{k}</strong>
   {[c.base,c.next,c.disk].map((text,i)=>{
    const data=readConfig(text,c.doc==='keys') as Record<string,unknown>
    return <p key={['base','local','disk'][i]}>{['Anterior','Mirai','Arquivo'][i]} · {JSON.stringify(k==='keybindings.json'?data:data[k])??'—'}</p>
   })}</div>)}
  <button type="button" onClick={()=>void resolveConflict(true)}>Manter Mirai</button>
  <button type="button" onClick={()=>void resolveConflict(false)}>Usar arquivo</button>
 </section>
}

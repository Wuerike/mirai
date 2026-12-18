import {SearchChoice} from '../ui/SearchChoice'
import {t} from '../settings/text'

export function BranchPicker({name,label,branches,reference,disabled,change}:{
  name:string; label?:string; branches:string[]; reference:string; disabled?:boolean; change:(reference:string)=>void
}) {
  if(!branches.length)return <p className="field-hint" role="status">{t('noBranchesAvailable')}</p>
  return <SearchChoice label={label??t('referenceForProject')+name} value={reference} placeholder={t('selectBranch')}
    options={branches.map(value=>({label:value,value}))} disabled={disabled} change={change}/>
}

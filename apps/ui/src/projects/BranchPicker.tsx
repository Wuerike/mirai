import { t } from '../settings/text'

const branchWidth=210
let context:CanvasRenderingContext2D|null=null

function clip(text:string) {
  context??=document.createElement('canvas').getContext('2d')
  if(!context)return text
  context.font=getComputedStyle(document.body).font
  if(context.measureText(text).width<=branchWidth)return text
  let end=text.length
  while(end>1 && context.measureText(text.slice(0,end)+'…').width>branchWidth)end--
  return text.slice(0,end)+'…'
}

export function BranchPicker({name,branches,reference,disabled,change}:{
  name:string; branches:string[]; reference:string; disabled?:boolean; change:(reference:string)=>void
}) {
  if(!branches.length)return <p className="field-hint" role="status">{t('noBranchesAvailable')}</p>
  return <select aria-label={t('referenceForProject')+name} title={reference} required value={reference} disabled={disabled}
    onChange={event=>change(event.target.value)}>
    <option value="">{t('selectBranch')}</option>
    {branches.map(branch=><option key={branch} value={branch} title={branch}>{clip(branch)}</option>)}
  </select>
}

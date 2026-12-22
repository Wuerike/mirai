import { Check, Button } from '../ui'
import {useLayoutEffect,useRef} from 'react'
import type {HandoffMode} from '@mirai/contracts'
import {Icon} from '../Icon'
import {t} from '../settings/text'
import {effortLabel,PickerAgentMark,type PickerSelection} from './ModelCatalogPanel'
import {pickerAgentName} from './pickerRules'

export type PickerReview={id:string;resume:boolean;selection:PickerSelection}
type Props={review:PickerReview;origin:PickerSelection;mode?:HandoffMode;onMode:(mode:HandoffMode)=>void;onBack:()=>void;onConfirm:()=>void;disabled?:boolean;error?:string}

const modes=[
  {value:'summary',title:'pickerSummary',description:'pickerSummaryHelp',icon:'summaryCard'},
  {value:'history',title:'pickerHistory',description:'pickerHistoryHelp',icon:'historyFolder'},
] as const

function AgentSelection({selection,label}:{selection:PickerSelection;label:string}){
  return <div className="picker-review-agent">
    <PickerAgentMark provider={selection.model.provider}/>
    <div><small>{label}</small><strong>{pickerAgentName(selection.model.provider)}</strong>
      <small>{selection.model.displayName}{selection.effort&&<> · {effortLabel(selection.effort)}</>}</small>
    </div>
  </div>
}
export function PickerHandoffReview({review,origin,mode,onMode,onBack,onConfirm,disabled,error}:Props){
  const heading=useRef<HTMLHeadingElement>(null)
  useLayoutEffect(()=>{heading.current?.focus()},[])
  return <div className="picker-review">
    <header data-density="header">
      <Button variant="ghost" onClick={onBack}><span aria-hidden="true">←</span>{t('pickerBack')}</Button>
      <h2 ref={heading} tabIndex={-1} data-menu-focus>{t('pickerReviewTitle')}</h2>
    </header>
    <div className="picker-review-body">
      <div className="picker-review-route">
        <AgentSelection selection={origin} label={t('pickerCurrentAgent')}/>
        <span aria-hidden="true">→</span>
        <AgentSelection selection={review.selection} label={t(review.resume?'pickerResumeThread':'pickerNewThread')}/>
      </div>
      <fieldset>
        <legend>{t('pickerContextMethod')}</legend>
        {modes.map(item=><label key={item.value} className="picker-review-mode">
          <span className="picker-model-icon"><Icon name={item.icon}/></span>
          <span><strong>{t(item.title)}</strong><small>{t(item.description)}</small></span>
          <Check type="radio" name="handoff-mode" value={item.value} checked={mode===item.value} onChange={()=>onMode(item.value)}/>
        </label>)}
      </fieldset>
    </div>
    <footer className="picker-footer"><div>{error&&<p role="alert">{error}</p>}</div>
      <Button variant="primary" disabled={!mode||disabled} onClick={onConfirm}>{t('pickerConfirmSwitch')}</Button>
    </footer>
  </div>
}

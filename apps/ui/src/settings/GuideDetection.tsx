import {useState} from 'react'
import {providerNames} from '@mirai/contracts'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {Notice,Recovery,Button} from '../ui'
import {t} from './text'

export function GuideDetection({issue,partial}:{issue:ActionReport;partial:boolean}){
  const [details,show]=useState(false)
  const message=issue.operation==='providers.status'&&!issue.provider?t('guideStatusHint'):
    partial&&issue.provider?t('guidePartialHint',providerNames[issue.provider]):t('guideDetectionHint')
  return <Recovery><div className="guide-detection" data-operation={issue.operation} data-partial={partial}>
    <Notice tone="warn" actions={<>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <span role="status">{message}</span>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function GuideSaveFailure({language,retry,issue}:{language:boolean;retry?:()=>void;issue?:ActionReport}){
  const [details,show]=useState(false)
  return <Recovery><div className="save-failure guide-save-failure">
    <Notice tone="warn" actions={<>
      {retry&&<Button size="sm" onClick={retry}>{t('tryAgain')}</Button>}
    {issue&&<Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>}
    </>}>
      <span role="status">{t(language?'guideLanguageUnknown':'guideSettingsUnknown')}</span>
    </Notice>
    {issue&&details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

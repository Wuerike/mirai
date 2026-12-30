import {useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {reviewQuery} from './queryRecovery'

function guidance(cause:string,line?:number){
  switch(cause){
    case 'querySyntax':case 'invalidQuery':return line?t('queryFixLine',line):t('queryFixSql')
    case 'emptyQuery':return t('queryAddSql')
    case 'queryAccessDenied':return t('queryUseData')
    case 'queryTooLong':return t('queryShorten')
    case 'queryTimedOut':case 'ETIMEDOUT':return t('queryReduce')
    case 'queryParquetInvalid':return t('queryReplaceParquet')
    case 'queryDataInvalid':return t('queryFixData')
    case 'treeItemChanged':return t('querySourceChanged')
    case 'invalidResponse':return t('queryMalformed')
    case 'ENOENT':case 'noLongerExists':return t('queryRestore')
    case 'EACCES':case 'invalidAccess':return t('queryPermission')
    case 'activityFolderUnavailable':case 'activityUnavailable':case 'checkoutUnavailableInThisActivity':return t('queryReconnect')
    case 'fileTooLargeToPreviewMb':return t('queryReduceFile')
    case 'invalidFile':case 'invalidPath':case 'fileOutsideTheActivity':case 'pathOutsideTheSelectedArea':
    case 'linkOutsideTheFileTree':case 'selectARegularFile':return t('querySourcePath')
    case 'unsupportedQueryFormatUseCsvTsvParquetJson':return t('querySupported')
    default:return t('queryInterrupted')
  }
}

export function QueryIssue({cause,line,stale=false,recover,busy=false}:{
  cause:string;line?:number;stale?:boolean;recover:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  const operation='data.query'
  const issue:ActionReport={intent:'dataQuery',operation,cause,outcome:'unavailable',attempts:[{operation,result:'failed'}]}
  return <Recovery><div className="query-issue" data-cause={cause} data-stale={stale} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'queryRunning':reviewQuery(cause)?'queryReviewSql':'retryQuery')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{guidance(cause,line)}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

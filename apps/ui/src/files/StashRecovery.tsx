import {useState} from 'react'
import type {BaseOperation} from '@mirai/contracts'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice} from '../ui'

export function StashRecovery({op,refresh,preserve,busy=false,stale=false}:{
  op:BaseOperation;refresh:()=>void;preserve:()=>void;busy?:boolean;stale?:boolean
}){
  const [details,show]=useState(false)
  const available=op.stashAvailable===true&&!!op.stash&&!stale
  const issue:ActionReport={operation:'base.pending',intent:'conflict',cause:available?'baseRecovery':'stashMissing',
    outcome:'unavailable',attempts:[{operation:'base.pending',result:stale?'failed':'ok'}]}
  return <div className="stash-recovery" data-available={available} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button data-recheck="" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)refresh()}}>{t('stashRecheck')}</Button>
      <Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(available?'baseRecovery':'stashMissingHelp')}</p>
    </Notice>
    {op.stash&&<p>{t('stashIdentifier')} <code>{op.stash}</code></p>}
    {!!op.collisions?.length&&<>
      <p>{t('stashCollisions')}</p>
      <ul>{op.collisions.map(file=><li key={file}><code>{file}</code></li>)}</ul>
    </>}
    <Button data-preserve="" disabled={!available||busy} onClick={preserve}>{t('basePreserve')}</Button>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

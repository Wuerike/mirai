import { Button } from '../ui'
import { t } from '../settings/text'
import { useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { errorText } from '../ui/useAction'

export function DirectoryAccess({environmentId,workspaceId,projectId,worktreeId}:Target) {
  const [revision,retry]=useState(0)
  const [result,setResult]=useState<{error?:Error;path?:string}>({})
  // biome-ignore lint/correctness/useExhaustiveDependencies: the retry button requests a fresh filesystem probe.
  useEffect(()=>{
    let active=true
    setResult({})
    const target={environmentId,...(workspaceId ? {workspaceId} : {}),...(projectId ? {projectId} : {}),...(worktreeId ? {worktreeId} : {})}
    void window.mirai!.command(command('workspace.verifyAccess',target)).then(
      value=>{if(active)setResult({path:String(value.path)})},
      error=>{if(active)setResult({error})})
    return ()=>{active=false}
  },[environmentId,workspaceId,projectId,worktreeId,revision])
  if(result.error) return <div><p role="alert">{errorText(result.error)}</p>
    <p>{t('fixFolderAccess')}{workspaceId ? '' : t('changeWorkspaceRootHint')}</p>
    <Button onClick={()=>retry(n=>n+1)}>{t('recheckAccess')}</Button></div>
  if(worktreeId&&result.path)return <p className="field-hint" role="status">{t('writeChecked')}</p>
  return <p className="field-hint" role="status">{result.path ? t('folderWriteAccessVerified', result.path) : t('checkingFolderAccess')}</p>
}

import { useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { errorText } from '../ui/useAction'

export function DirectoryAccess({environmentId,workspaceId,projectId,worktreeId}:Target) {
  const [revision,retry]=useState(0)
  const [result,setResult]=useState<{error?:string;path?:string}>({})
  // biome-ignore lint/correctness/useExhaustiveDependencies: the retry button requests a fresh filesystem probe.
  useEffect(()=>{
    let active=true
    setResult({})
    const target={environmentId,...(workspaceId ? {workspaceId} : {}),...(projectId ? {projectId} : {}),...(worktreeId ? {worktreeId} : {})}
    void window.mirai!.command(command('workspace.verifyAccess',target)).then(
      value=>{if(active)setResult({path:String(value.path)})},
      error=>{if(active)setResult({error:errorText(error)})})
    return ()=>{active=false}
  },[environmentId,workspaceId,projectId,worktreeId,revision])
  if(result.error) return <div><p role="alert">{result.error}</p>
    <p>Corrija o acesso à pasta.{workspaceId ? '' : ' Para usar outra raiz, altere MIRAI_WORKSPACE_ROOT e reinicie o serviço.'}</p>
    <button type="button" onClick={()=>retry(n=>n+1)}>Revalidar acesso</button></div>
  return <p className="field-hint" role="status">{result.path ? `Escrita verificada em ${result.path}` : 'Verificando acesso à pasta…'}</p>
}

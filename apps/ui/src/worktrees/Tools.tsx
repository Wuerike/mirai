import { t } from '../settings/text'
import { lazy, Suspense, useEffect, useState } from 'react'
import { command, type FileDiffVersions, type Target } from '@mirai/contracts'
import type { OpenFile } from '../files/FileView'
import { Icon } from '../Icon'
import { errorText } from '../ui/useAction'

import { parseGitPatch, type PatchBlock } from '../chat/diff'
import { ModePicker, useDiffMode,useWordWrap } from '../diff/Mode'
import { PatchView } from '../diff/PatchView'
const FileDiff = lazy(()=>import('../diff/FileDiff'))

export interface CheckoutTool {kind:'diff'|'terminal';target:Target; name:string;path:string;terminalId?:string;file?:string;staged?:boolean}
export type WorkspaceItem = OpenFile | CheckoutTool
const TerminalView = lazy(()=>import('./TerminalView'))

function hasBoth(versions?:FileDiffVersions): versions is {kind:'text';original:string;modified:string} {
  return versions?.kind==='text' && versions.original!==null && versions.modified!==null
}
interface Section { label:string; blocks:PatchBlock[]; versions?:FileDiffVersions; previousPath?:string }

function DiffView({target,file,staged}:{target:Target;file?:string;staged?:boolean}) {
  const mode=useDiffMode()
  const {wrap,onKeyDownCapture}=useWordWrap()
  const [revision,refresh] = useState(0)
  const [sections,setSections] = useState<Section[]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    let active=true
    setError('')
    void window.mirai!.command(command('worktree.diff',target,{revision,...(file===undefined ? {} : {file,staged:!!staged})})).then(data=>{
      if (!active) return
      if (file!==undefined) {
        const previousPath=typeof data.previousPath==='string' ? data.previousPath : undefined
        const label=(previousPath ? previousPath+' → ' : '')+file+' · '+(staged ? 'staged' : t("não staged"))
        const versions=data.versions as FileDiffVersions|undefined
        setSections(data.diff ? [{label,previousPath,versions,
          blocks:hasBoth(versions) || versions?.kind==='binary' ? [] : parseGitPatch(String(data.diff))}] : [])
      } else {
        setSections([[t("Commits da atividade"),data.committed],[t("No índice"),data.staged],[t("Alterações locais"),data.working]]
          .flatMap(([label,patch])=>typeof patch==='string' && patch ? [{label:String(label),blocks:parseGitPatch(patch)}] : []))
      }
    }).catch(err=>{if(active) {setSections(undefined);setError(errorText(err))}})
    return ()=>{active=false}
  },[target,revision,file,staged])
  // biome-ignore lint/a11y/noStaticElementInteractions: descendants include keyboard-focusable diff panes and mode buttons.
  return <div className="diff-view" data-wrap={wrap} onKeyDownCapture={onKeyDownCapture}>
    <div className="actions"><ModePicker mode={mode}/><button type="button" onClick={()=>refresh(n=>n+1)}><Icon name="refresh"/>{t("Atualizar diff")}</button></div>
    {error && <p role="alert">{error}</p>}
    {!sections && !error && <p role="status">{t("Carregando diff…")}</p>}
    {sections?.length === 0 && <p>{file===undefined ? t("Checkout sem alterações.") : t("Este arquivo não tem mais alterações neste lado.")}</p>}
    {sections?.map(({label,versions,blocks,previousPath})=>{
      const complete=file!==undefined && hasBoth(versions)
      return <section className={complete?'diff-section complete':'diff-section'} key={label}><h2>{label}</h2>
        {complete ? <Suspense fallback={<p role="status">{t("Carregando editor…")}</p>}><FileDiff path={file} previousPath={previousPath}
          original={versions.original} modified={versions.modified} mode={mode} wrap={wrap}/></Suspense> :
          versions?.kind==='binary' ? <p>{t("Arquivo binário. Comparação de texto indisponível.")}</p> :
          <>{versions?.kind==='text' && <p>{versions.original===null ? t("Arquivo adicionado") : t("Arquivo excluído")}</p>}
            {versions?.kind==='unavailable' && <p>{t("Versões completas indisponíveis. Exibindo o patch do Git.")}</p>}
            <PatchView blocks={blocks} mode={mode} wrap={wrap}/></>}
      </section>
    })}
  </div>
}
export function Tools({item,onChat}:{item:CheckoutTool;onChat?:(target:Target)=>void}) {
  return <section className="tool-view">
    {item.kind==='diff' ? <DiffView target={item.target} file={item.file} staged={item.staged}/> :
      <Suspense fallback={<p className="tool-loading" role="status">{t("Abrindo terminal…")}</p>}><TerminalView target={item.target} terminalId={item.terminalId} onChat={onChat}/></Suspense>}
  </section>
}

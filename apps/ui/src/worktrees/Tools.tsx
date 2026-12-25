import {BaseConflictEditor,useOperation} from '../files/BaseConflictEditor'
import { IconButton } from '../ui'
import { useTabScroll } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { command, tabKey, type FileDiffVersions, type Target } from '@mirai/contracts'
import type { OpenFile } from '../files/FileView'
import { errorText } from '../ui/useAction'

import { parseGitPatch, type PatchBlock } from '../chat/diff'
import { changeLabel, ModePicker, useDiffMode,useWordWrap } from '../diff/Mode'
import { PatchView } from '../diff/PatchView'
const FileDiff = lazy(()=>import('../diff/FileDiff'))

export interface CheckoutTool {kind:'diff'|'terminal';target:Target; name:string;path:string;terminalId?:string;file?:string;staged?:boolean}
export type WorkspaceItem = OpenFile | CheckoutTool
const TerminalView = lazy(()=>import('./TerminalView'))

function hasBoth(versions?:FileDiffVersions): versions is {kind:'text';original:string;modified:string} {
  return versions?.kind==='text' && versions.original!==null && versions.modified!==null
}
interface Section { label:string; blocks:PatchBlock[]; versions?:FileDiffVersions; previousPath?:string }

function DiffView(item:CheckoutTool) {
  const {target,file,staged,name}=item
  const op=useOperation(target,file===undefined)
  const tab=tabKey({...item,kind:'diff'})
  const body=useRef<HTMLDivElement>(null)
  const mode=useDiffMode()
  const {wrap,onKeyDownCapture}=useWordWrap(tab)
  const [revision,refresh] = useState(0)
  useEffect(()=>{
    function updated(event:Event){
      if((event as CustomEvent).detail===target.worktreeId)refresh(n=>n+1)
    }
    window.addEventListener('mirai-base',updated)
    return ()=>window.removeEventListener('mirai-base',updated)
  },[target.worktreeId])
  const [sections,setSections] = useState<Section[]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    let active=true
    setSections(undefined)
    setError('')
    void window.mirai!.command(command('worktree.diff',target,{revision,...(file===undefined ? {} : {file,staged:!!staged})})).then(data=>{
      if (!active) return
      if (file!==undefined) {
        const previousPath=typeof data.previousPath==='string' ? data.previousPath : undefined
        const label=(previousPath ? previousPath+' → ' : '')+file+' · '+changeLabel(!!staged)
        const versions=data.versions as FileDiffVersions|undefined
        setSections(data.diff ? [{label,previousPath,versions,
          blocks:hasBoth(versions) || versions?.kind==='binary' ? [] : parseGitPatch(String(data.diff))}] : [])
      } else {
        setSections([[t('activityCommits'),data.committed],[changeLabel(true),data.staged],[changeLabel(false),data.working]]
          .flatMap(([label,patch])=>typeof patch==='string' && patch ? [{label:String(label),blocks:parseGitPatch(patch)}] : []))
      }
    }).catch(err=>{if(active) {setSections(undefined);setError(errorText(err))}})
    return ()=>{active=false}
  },[target,revision,file,staged])
  useTabScroll(body,tab,'diff-body',!!sections?.length)
  if(op&&file===undefined)return <BaseConflictEditor key={op.id+op.stage} operation={op} target={target}/>
  const title=file===undefined ? name : sections?.[0]?.label ?? file+' · '+changeLabel(!!staged)
  // biome-ignore lint/a11y/noStaticElementInteractions: descendants include keyboard-focusable diff panes and mode buttons.
  return <div className={file===undefined?'diff-view':'diff-view diff-section'} data-wrap={wrap} onKeyDownCapture={onKeyDownCapture}>
    <header className="file-bar diff-bar" data-density="compact">
      <h2 title={title}><span>{title}</span></h2>
      <ModePicker mode={mode} compact/>
      <IconButton icon="refresh" title={t('refreshDiff')} label={t('refreshDiff')} onClick={()=>refresh(n=>n+1)}/>
    </header>
    {error && <p role="alert">{error}</p>}
    {!sections && !error && <p role="status">{t('loadingDiff')}</p>}
    {sections?.length === 0 && <p>{file===undefined ? t('checkoutHasNoChanges') : t('fileSideHasNoChanges')}</p>}
    {sections && sections.length>0 && <div className="diff-body" ref={body}>
      {sections.map(({label,versions,blocks,previousPath})=>{
        if(file===undefined) return <section className="diff-section" key={label}>
          <h2>{label}</h2>
          <PatchView blocks={blocks} mode={mode} wrap={wrap} checkout="project" tab={tab} view={label}/>
        </section>
        if(hasBoth(versions)) return <Suspense key={label} fallback={<p role="status">{t('loadingEditor')}</p>}>
          <FileDiff path={file} previousPath={previousPath} original={versions.original} modified={versions.modified} mode={mode} wrap={wrap} tab={tab}/>
        </Suspense>
        if(versions?.kind==='binary') return <p key={label}>{t('binaryFileDiffUnavailable')}</p>
        return <section className="diff-patch" key={label}>
          {versions?.kind==='text' && <p>{versions.original===null ? t('addedFile') : t('deletedFile')}</p>}
          {versions?.kind==='unavailable' && <p>{t('gitPatchFallback')}</p>}
          <PatchView blocks={blocks} mode={mode} wrap={wrap} checkout="file" tab={tab}/>
        </section>
      })}
    </div>}
  </div>
}
export function Tools({item,focused}:{item:CheckoutTool;focused?:boolean}) {
  return <section className="tool-view">
    {item.kind==='diff' ? <DiffView {...item}/> :
      <Suspense fallback={<p className="tool-loading" role="status">{t('openingTerminal')}</p>}><TerminalView target={item.target} terminalId={item.terminalId} focused={focused}/></Suspense>}
  </section>
}

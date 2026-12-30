import {notifyBase,useOperation} from '../files/useOperation'
import {ConflictIssue} from '../files/ConflictIssue'
import {BaseConflictEditor} from '../files/BaseConflictEditor'
import { IconButton } from '../ui'
import { useTabScroll } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { Component,lazy,Suspense,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode } from 'react'
import {tabKey,type Target} from '@mirai/contracts'
import {parseGitPatch,type DiffMode} from '../chat/diff'
import {changeLabel,ModePicker,useDiffMode,useDiffModeIssue,useWordWrap} from '../diff/Mode'
import {DiffIssue} from '../diff/DiffIssue'
import {diffReader,parts} from '../diff/diffRecovery'
import {PatchView} from '../diff/PatchView'

export interface CheckoutTool {kind:'diff'|'terminal';target:Target; name:string;path:string;terminalId?:string;file?:string;staged?:boolean}
const TerminalView = lazy(()=>import('./TerminalView'))

class EditorBoundary extends Component<{children:ReactNode;fallback:ReactNode}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.fallback:this.props.children}
}

type View={mode:DiffMode;wrap:boolean;tab:string}
function EditorComparison({patch,recover,...props}:View&{recover:(action:()=>void)=>void;path:string;previousPath?:string;original:string;modified:string;patch:string}){
  const [attempt,retry]=useState(0)
  return <EditorBoundary key={attempt} fallback={<>
    <DiffIssue issue={{operation:'diff.editor',intent:'diff',cause:'unknown',outcome:'unavailable',
      attempts:[{operation:'diff.editor',result:'failed'}]}} recover={()=>void recover(()=>retry(value=>value+1))}/>
    <PatchSection {...props} patch={patch}/>
  </>}>
    <LazyComparison {...props}/>
  </EditorBoundary>
}

function LazyComparison(props:View&{path:string;previousPath?:string;original:string;modified:string}){
  const [Editor]=useState(()=>lazy(()=>import('../diff/FileDiff')))
  return <Suspense fallback={<p role="status">{t('loadingEditor')}</p>}><Editor {...props}/></Suspense>
}

function PatchSection({patch,label,side,...view}:View&{patch:string;label?:string;side?:string}){
  const blocks=useMemo(()=>parseGitPatch(patch),[patch])
  return <section className={label?'diff-section':'diff-patch'}>
    {label&&<h2>{label}</h2>}
    <PatchView blocks={blocks} {...view} checkout={label?'project':'file'} view={side}/>
  </section>
}

function DiffView(item:CheckoutTool) {
  const {target,file,staged,name}=item
  const pending=useOperation(target,file===undefined)
  const op=pending.op
  const pendingIssue=pending.issue&&<ConflictIssue issue={pending.issue} recover={()=>notifyBase(target)}/>
  const tab=tabKey({...item,kind:'diff'})
  const body=useRef<HTMLDivElement>(null)
  const refresh=useRef<HTMLButtonElement>(null)
  async function recover(action:()=>void|Promise<void>){
    await action()
    requestAnimationFrame(()=>{
      if(document.activeElement===document.body)refresh.current?.focus()
    })
  }
  const mode=useDiffMode()
  const preference=useDiffModeIssue()
  const {wrap,onKeyDownCapture}=useWordWrap(tab)
  const [reader]=useState(()=>diffReader(request=>window.mirai!.command(request),target,file,staged))
  const {busy,issue,value,stale}=useSyncExternalStore(reader.subscribe,reader.get)
  useEffect(()=>{
    void reader.read()
    function updated(event:Event){
      if((event as CustomEvent).detail===target.worktreeId)void reader.read()
    }
    window.addEventListener('mirai-base',updated)
    return ()=>window.removeEventListener('mirai-base',updated)
  },[target.worktreeId,reader])
  const labels={committed:t('activityCommits'),staged:changeLabel(true),working:changeLabel(false)}
  const visible=parts.filter(part=>value?.patches[part])
  const versions=value?.versions
  const patch=value?.patches[staged?'staged':'working']
  const view={tab,wrap,mode}
  useTabScroll(body,tab,'diff-body',!!visible.length)
  if(op&&file===undefined)return <>{pendingIssue}<BaseConflictEditor key={JSON.stringify([op.id,op.stage,['merge','restoreConflict'].includes(op.stage)?undefined:op.version])} operation={op} target={target} checking={pending.busy} stale={!!pending.issue}/></>
  const title=file===undefined?name:(value?.previousPath?value.previousPath+' → ':'')+file+' · '+changeLabel(!!staged)
  // biome-ignore lint/a11y/noStaticElementInteractions: descendants include keyboard-focusable diff panes and mode buttons.
  return <div className={file===undefined?'diff-view':'diff-view diff-section'} data-wrap={wrap} onKeyDownCapture={onKeyDownCapture}>
    <header className="file-bar diff-bar" data-density="compact">
      <h2 title={title}><span>{title}</span></h2>
      <ModePicker mode={mode} compact/>
      <IconButton ref={refresh} icon="refresh" title={t('refreshDiff')} label={t('refreshDiff')} loading={busy} onClick={()=>void recover(reader.read)}/>
    </header>
    {pendingIssue}
    {preference&&<DiffIssue issue={preference.issue} recover={()=>void recover(preference.recover)}/>}
    {issue&&<DiffIssue local={!visible.length} issue={issue} busy={busy} stale={stale} missing={value?.missing.map(part=>labels[part]).join(', ')}
      recover={()=>void recover(reader.read)}/>}
    {!value&&!issue&&<p role="status">{t('loadingDiff')}</p>}
    {value&&!visible.length&&!issue&&<p className="diff-empty">{file===undefined?t('checkoutHasNoChanges'):t('fileSideHasNoChanges')}</p>}
    {!!visible.length&&<div className="diff-body" ref={body} aria-busy={busy}>
      {file===undefined?visible.map(part=><PatchSection key={part} {...view} label={labels[part]} patch={value!.patches[part]!} side={part}/>):
        versions?.kind==='binary'?<p className="diff-binary">{t('binaryFileDiffUnavailable')}</p>:
        versions?.kind==='text'&&versions.original!==null&&versions.modified!==null?
          <EditorComparison recover={recover} {...view} path={file} previousPath={value?.previousPath} original={versions.original} modified={versions.modified} patch={patch!}/>:
          <>
            {versions?.kind==='text'&&<p>{versions.original===null?t('addedFile'):t('deletedFile')}</p>}
            <PatchSection {...view} patch={patch!}/>
          </>}
    </div>}
  </div>
}

export function Tools({item,focused}:{item:CheckoutTool;focused?:boolean}) {
  return <section className="tool-view">
    {item.kind==='diff' ? <DiffView key={tabKey({...item,kind:'diff'})} {...item}/> :
      <Suspense fallback={<p className="tool-loading" role="status">{t('openingTerminal')}</p>}><TerminalView target={item.target} terminalId={item.terminalId} focused={focused}/></Suspense>}
  </section>
}

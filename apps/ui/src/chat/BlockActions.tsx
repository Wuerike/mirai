import {command,type Target,type WorkspaceTab} from '@mirai/contracts'
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {titleCall} from '../workspaces/renameRecovery'
import {Button,IconButton} from '../ui'
import {t} from '../settings/text'
import {composerKey} from './composerTarget'
import {blockFailure,blockTerminal,checkedLanguages,shellLabel,type BlockIntent} from './blockRecovery'
import {BlockIssue} from './BlockIssue'

type Lookup={languages:string[];issue?:ActionReport;loading?:boolean}
export function useBlockCommands(target:Target,enabled:boolean,open:(tab:WorkspaceTab)=>void){
  const [lookup,setLookup]=useState<Lookup>({languages:[]})
  const sequence=useRef(0)
  const busy=useRef(false)
  const {environmentId}=target
  const read=useCallback(async()=>{
    if(!enabled||busy.current)return
    const token=++sequence.current
    busy.current=true
    setLookup(previous=>({...previous,loading:true}))
    try{
      const languages=checkedLanguages(await titleCall(request=>window.mirai!.command(request),command('terminal.languages',{environmentId})))
      if(sequence.current===token)setLookup({languages})
    }catch(error){
      if(sequence.current===token)setLookup(previous=>({languages:[],issue:blockFailure('terminal.languages',classify(error),previous.issue)}))
    }finally{if(sequence.current===token)busy.current=false}
  },[enabled,environmentId])
  useEffect(()=>{
    if(enabled)void read()
    else setLookup({languages:[]})
    return ()=>{sequence.current++;busy.current=false}
  },[enabled,read])
  return {target,open,read,enabled,...lookup}
}

export type BlockCommands=ReturnType<typeof useBlockCommands>
export const CommandContext=createContext<BlockCommands|undefined>(undefined)
const active=new Map<string,ReturnType<typeof blockTerminal>>()

export function BlockActions({identity,content,language,preview,toggle,children,streaming}:{
  identity?:string;content:string;language:string;preview:boolean;toggle?:()=>void;children:React.ReactNode;streaming:boolean
}){
  const actions=useContext(CommandContext)
  const key=actions&&identity?composerKey(actions.target)+identity:undefined
  const [controller]=useState(()=>key&&active.get(key)||blockTerminal(actions?.target??{environmentId:'unavailable'},request=>window.mirai!.command(request)))
  const state=useSyncExternalStore(controller.subscribe,controller.get,controller.get)
  const [copying,setCopying]=useState(false)
  const [copied,setCopied]=useState(false)
  const [issue,setIssue]=useState<ActionReport>()
  const current=useRef(false)
  const owner=useRef<HTMLDivElement>(null)
  const focus=useRef<string|undefined>(undefined)
  useLayoutEffect(()=>{
    current.current=true
    return ()=>{current.current=false}
  },[])
  useLayoutEffect(()=>{
    if(!focus.current||copying||state.busy||actions?.loading)return
    if(document.activeElement===document.body)owner.current?.querySelector<HTMLElement>(focus.current)?.focus({preventScroll:true})
    focus.current=undefined
  })
  function dismiss(){
    focus.current='[data-copy-code]'
    setIssue(undefined)
  }
  async function copy(){
    if(copying)return
    setCopying(true)
    setCopied(false)
    try{
      await navigator.clipboard.writeText(content)
      dismiss()
      setCopied(true)
    }catch{setIssue(blockFailure('clipboard.writeText','clipboardUnavailable',issue))}
    finally{setCopying(false)}
  }
  const label=language.toLowerCase()
  const available=!!actions?.enabled&&!streaming&&!!content.trim()&&actions.languages.includes(label)
  async function run(intent?:BlockIntent){
    if(!key||!actions?.enabled||state.busy||intent&&!available)return
    if(intent&&active.has(key))return
    active.set(key,controller)
    if(!intent)focus.current='[data-review-command], [data-execute-command]'
    const tab=await (intent?controller.start(content,intent):controller.recover())
    if(!controller.get().issue)active.delete(key)
    if(current.current&&tab)actions.open(tab)
  }
  const blocked=!!state.issue||state.busy
  return <div className="code-block" ref={owner}>
    <div className="code-controls" data-density="compact"><span>{language}</span>
      {toggle&&<Button variant="ghost" aria-pressed={preview} onClick={toggle}>{t(preview?'viewCode':'preview')}</Button>}
      <IconButton data-copy-code="" icon="copy" label={t('copy')} title={t('copy')} aria-disabled={copying} onClick={()=>void copy()}/>
      {key&&available&&<>
        <IconButton data-review-command="" icon="edit" label={t('reviewInTerminal')} disabled={blocked} onClick={()=>void run('review')}/>
        <IconButton data-execute-command="" icon="play" label={t('runInTerminal')} disabled={blocked} onClick={()=>void run('execute')}/>
      </>}
    </div>
    {children}
    {copied&&<span role="status">{t('copied')}</span>}
    {issue&&<BlockIssue issue={issue} busy={copying} recover={()=>void copy()} dismiss={dismiss}/>}
    {state.issue&&<BlockIssue issue={state.issue} busy={state.busy||!actions?.enabled} mode={state.intent} recover={()=>void run()}/>}
    {!streaming&&actions?.enabled&&actions.issue&&shellLabel(label)&&<BlockIssue issue={actions.issue} busy={actions.loading} recover={()=>{
      focus.current='[data-review-command], [data-copy-code]'
      void actions.read()
    }}/>}
  </div>
}

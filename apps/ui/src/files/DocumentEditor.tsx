import {useEffect,useRef,useState,type ComponentProps} from 'react'
import {t} from '../settings/text'
import {LoadingStatus,Textarea} from '../ui'
import {FileIssue} from './FileIssue'

type Editor=typeof import('./CodeEditor').default
let loaded:Editor|undefined

// Both the module download and initialization can fail before Monaco owns a model.
export function DocumentEditor({untitled=false,...props}:ComponentProps<Editor>&{untitled?:boolean}){
  const [Editor,setEditor]=useState<Editor|undefined>(()=>loaded)
  const [failed,setFailed]=useState(false)
  const retryFocus=useRef(false)
  const [grammar,setGrammar]=useState(false)
  const [checking,setChecking]=useState(false)
  const language=useRef<()=>Promise<void>>(async()=>{})
  useEffect(()=>{
    if(failed||Editor)return
    let active=true
    void import('./CodeEditor').then(module=>{
      loaded=module.default
      if(active)setEditor(()=>module.default)
    },()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },[failed,Editor])
  if(failed)return <div className="editor-fallback">
    <Textarea aria-label={t('textEditor')} value={props.value} readOnly spellCheck={false}/>
    <FileIssue local operation="editor.load" cause="unknown" hasText untitled={untitled} recover={()=>{
      setFailed(false)
      setGrammar(false)
      setEditor(undefined)
      retryFocus.current=true
    }}/>
  </div>
  if(!Editor)return <LoadingStatus label={t('loadingCodeEditor')}/>
  return <>
    <Editor {...props} handle={handle=>{
      if(typeof props.handle==='function')props.handle(handle)
      else if(props.handle)props.handle.current=handle
      if(handle&&retryFocus.current){
        retryFocus.current=false
        if(document.activeElement===document.body)handle.focus()
      }
    }} onStartupFailure={()=>setFailed(true)} onGrammarFailure={retry=>{
      language.current=retry
      setGrammar(true)
    }}/>
    {grammar&&<FileIssue operation="editor.language" cause="unknown" hasText untitled={untitled} busy={checking} recover={()=>{
      setChecking(true)
      void language.current().then(()=>setGrammar(false),()=>setGrammar(true)).finally(()=>setChecking(false))
    }}/>}
  </>
}

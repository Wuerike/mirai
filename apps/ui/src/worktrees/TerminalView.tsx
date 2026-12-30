import { Textarea } from '../ui'
import {profile,observeProfile} from "../settings/profile"
import { shortcut } from '../settings/keyboard'
import { onAppearance,colorOf } from '../settings/appearance'
import { t } from '../settings/text'
import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { terminalInteractions } from './terminalInteractions'
import { command, validTerminalReview, type Command, type Target } from '@mirai/contracts'
import '@xterm/xterm/css/xterm.css'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'
import {TerminalViewIssue} from './TerminalViewIssue'
import {checkedPage,checkedSubmission,checkTerminal,openShell,terminalFailure,type ViewOperation,type ViewFailure} from './terminalViewRecovery'

const drafts=new Map<string,string>()
const pending=new Map<string,ViewFailure>()
const openings=new Map<string,Command>()

/** The terminal's colors, read from the theme tokens so xterm matches the rest of the window. */
function terminalTheme() {
  const token=colorOf
  const keys=['black','red','green','yellow','blue','magenta','cyan','white','brightBlack','brightRed','brightGreen','brightYellow','brightBlue','brightMagenta','brightCyan','brightWhite']
  return {...Object.fromEntries(keys.map((k,i)=>[k,token('--ansi-'+i)])),background:token('--terminal-bg'),foreground:token('--terminal-fg'),cursor:token('--terminal-cursor'),selectionBackground:token('--terminal-selection')}
}

export default function TerminalView({target,terminalId,focused=true}:{target:Target;terminalId?:string;focused?:boolean}) {
  const host = useRef<HTMLElement>(null)
  const focusOnOpen = useRef(focused)
  focusOnOpen.current=focused
  const [review,setReview]=useState<string>()
  const reviewRef=useRef<HTMLTextAreaElement>(null)
  const [status,setStatus] = useState('')
  const [failures,setFailures]=useState<(ViewFailure&{busy:boolean})[]>([])
  const [locked,setLocked]=useState(false)
  const recover=useRef<(failure:ViewFailure)=>Promise<void>>(async()=>{})
  const submit=useRef<(text:string)=>void>(()=>{})
  const destination=JSON.stringify(target)
  useEffect(()=>{
    const scope=JSON.parse(destination) as Target
    if (!host.current) return
    let active=true
    setReview(undefined)
    setStatus('')
    setFailures([])
    setLocked(false)
    Terminal.strings.promptLabel=t('terminalInput')
    const emulator = new Terminal({disableStdin:true,screenReaderMode:true,fontSize:14,theme:terminalTheme()})
    const unsubscribe=onAppearance(()=>{emulator.options.theme=terminalTheme()})
    const fit = new FitAddon()
    emulator.loadAddon(fit)
    emulator.open(host.current)
    // The bundled mono face loads on demand; xterm measures its cells again when the family changes.
    const mono=getComputedStyle(document.documentElement).getPropertyValue('--mono').trim()
    function applyFont(){const {values}=profile();emulator.options.fontFamily=String(values["terminal.integrated.fontFamily"]||mono);emulator.options.fontSize=Number(values["terminal.integrated.fontSize"]);fit.fit()}
    applyFont()
    const unsubscribeProfile=observeProfile(()=>{
      const {values}=profile()
      if(emulator.options.fontFamily!==String(values["terminal.integrated.fontFamily"]||mono)||emulator.options.fontSize!==Number(values["terminal.integrated.fontSize"]))applyFont()
    })
    if(mono)void document.fonts.load(`14px ${mono}`).then(()=>{if(active)applyFont()},()=>{})
    const send=(request:Command)=>window.mirai!.command(request)
    const scopeKey=JSON.stringify([destination,terminalId])
    const opening=openings.get(scopeKey)??command('terminal.open',scope)
    let id=terminalId,reader='',after=0,firstRead=true,reading=false,ended=false,ready=false
    let generation=0,clipboardVersion=0,lastCopy='',resizeVersion=0
    const issues=new Map<ViewOperation,ViewFailure>()
    const busy=new Set<ViewOperation>()
    function blocked(){
      return !ready||ended||issues.has('terminal.write')||issues.has('terminal.submitReview')||
        issues.has('terminal.read')&&issues.get('terminal.read')?.state!=='truncated'
    }
    function render(){
      if(!active)return
      emulator.options.disableStdin=blocked()
      setFailures([...issues.values()].map(issue=>({...issue,busy:busy.has(issue.operation)})))
      setLocked(blocked()||busy.has('terminal.submitReview'))
    }
    function clear(operation:ViewOperation){
      issues.delete(operation)
      render()
    }
    function show(failure:ViewFailure){
      if(!active)return
      if(failure.state==='ended'){
        ended=true
        setStatus(t('shellStopped'))
      }
      issues.set(failure.operation,failure)
      render()
    }
    function restore(){
      requestAnimationFrame(()=>{
        if(!active||!focusOnOpen.current||document.activeElement!==document.body)return
        if(reviewRef.current&&!reviewRef.current.readOnly)reviewRef.current.focus()
        else if(!ended)emulator.focus()
      })
    }
    async function check(failure:ViewFailure){
      if(!id||!active)return
      const checking=!busy.has(failure.operation)
      busy.add(failure.operation)
      const result=await checkTerminal(send,scope,id,failure)
      if(checking)busy.delete(failure.operation)
      if(!active)return
      if(failure.operationId){
        if(result&&result.state!=='ended')pending.set(scopeKey,result)
        else pending.delete(scopeKey)
      }
      if(result)show(result)
      else{
        if(failure.operation==='terminal.submitReview'){
          drafts.delete(scopeKey)
          setReview(undefined)
        }
        clear(failure.operation)
      }
    }
    async function copy(text:string){
      const token=++clipboardVersion
      try{
        await navigator.clipboard.writeText(text)
        if(active&&token===clipboardVersion){
          lastCopy=''
          clear('clipboard.writeText')
        }
      }catch{
        if(active&&token===clipboardVersion){
          lastCopy=text
          show(terminalFailure('clipboard.writeText','clipboardUnavailable','review'))
        }
      }
    }
    const disposeInteractions=terminalInteractions(emulator,text=>void copy(text))
    async function poll(reset=false){
      if(!active||reading||ended||!id)return
      reading=true
      reader=crypto.randomUUID()
      const cursor=reset?0:after
      try{
        const request=command('terminal.read',scope,{id,after:cursor,reader,wait:ready&&!firstRead&&!reset})
        const page=checkedPage(await detailCall(send,request),cursor)
        if(!active)return
        const replay=firstRead||reset||page.truncated
        if(firstRead){
          const draft=drafts.get(scopeKey)
          if(draft!==undefined||page.review!==undefined){
            setReview(draft??page.review)
            if(page.review===undefined&&!issues.has('terminal.submitReview')){
              const lost=terminalFailure('terminal.submitReview','revisionUnavailable','review')
              lost.consumed=true
              lost.issue.outcome='changed'
              show(lost)
            }
            requestAnimationFrame(()=>{if(active&&focusOnOpen.current)reviewRef.current?.focus()})
          }
        }
        if(reset)emulator.reset()
        if(replay){ready=false;emulator.options.disableStdin=true}
        if(page.output)await new Promise<void>(resolve=>emulator.write(page.output,resolve))
        if(!active)return
        firstRead=false
        ready=true
        after=page.end
        if(page.exitCode!==undefined){
          ended=true
          pending.delete(scopeKey)
          drafts.delete(scopeKey)
          setStatus(t('terminalExitPrefix')+page.exitCode+')')
        }
        if(page.truncated)show(terminalFailure('terminal.read','invalidCursor','truncated'))
        else if(issues.get('terminal.read')?.state!=='truncated')clear('terminal.read')
        else render()
      }catch(error){
        if(!active)return
        ready=false
        generation++
        render()
        await check(terminalFailure('terminal.read',classify(error)))
        return
      }finally{reading=false}
      if(active&&!ended)void poll()
    }
    async function resize(manual=false){
      if(!active||ended||!id||!manual&&issues.has('terminal.resize'))return
      const token=++resizeVersion
      try{
        await detailCall(send,command('terminal.resize',scope,{id,cols:emulator.cols,rows:emulator.rows}))
        if(token===resizeVersion&&issues.has('terminal.resize'))clear('terminal.resize')
      }catch(error){
        if(!active||ended||token!==resizeVersion)return
        const failure=await checkTerminal(send,scope,id,terminalFailure('terminal.resize',classify(error)))
        if(failure&&active&&!ended&&token===resizeVersion)show(failure)
      }
    }
    const resized=emulator.onResize(()=>void resize())
    const observer=new ResizeObserver(()=>{if(active)fit.fit()})
    observer.observe(host.current)
    let writes=Promise.resolve()
    async function deliver(operation:'terminal.write'|'terminal.submitReview',input:string){
      if(!active||!id||blocked())return
      const request=command(operation,scope,{id,input})
      const failure=terminalFailure(operation,'unknown','unknown',request.operationId)
      pending.set(scopeKey,failure)
      try{
        const reply=await detailCall(send,request)
        if(operation==='terminal.submitReview')checkedSubmission(reply)
        if(pending.get(scopeKey)!==failure)return
        pending.delete(scopeKey)
        if(operation==='terminal.submitReview'){
          drafts.delete(scopeKey)
          if(active){setReview(undefined);restore()}
        }
      }catch(error){
        failure.cause=failure.issue.cause=classify(error)
        if(!active)return
        generation++
        issues.set(operation,failure)
        const checking=check(failure)
        render()
        await checking
      }
    }
    const input=emulator.onData(text=>{
      if(blocked()||busy.has('terminal.submitReview'))return
      const token=generation
      writes=writes.then(()=>token===generation?deliver('terminal.write',text):undefined)
    })
    submit.current=text=>{
      if(blocked()||busy.has('terminal.submitReview'))return
      drafts.set(scopeKey,text)
      if(!validTerminalReview(text)){
        const invalid=terminalFailure('terminal.submitReview','invalidTerminalInput','review')
        invalid.issue.outcome='unchanged'
        show(invalid)
        return
      }
      busy.add('terminal.submitReview')
      render()
      const token=generation
      writes=writes.then(()=>token===generation?deliver('terminal.submitReview',text):undefined).finally(()=>{
        busy.delete('terminal.submitReview')
        render()
      })
    }
    async function start(previous?:ViewFailure){
      if(!id){
        const original=previous??(openings.has(scopeKey)?terminalFailure('terminal.open','unknown','unknown',opening.operationId):undefined)
        openings.set(scopeKey,opening)
        const result=await openShell(send,opening,original)
        if(typeof result==='string'||result.state==='ended')openings.delete(scopeKey)
        if(!active)return
        if(typeof result!=='string'){show(result);return}
        id=result
        clear('terminal.open')
      }
      const outstanding=pending.get(scopeKey)
      if(outstanding){
        issues.set(outstanding.operation,outstanding)
        if(outstanding.operation==='terminal.submitReview'){
          setReview(drafts.get(scopeKey))
          render()
        }
        await check(outstanding)
        if(!active||ended)return
      }
      fit.fit()
      void resize()
      if(focusOnOpen.current)emulator.focus()
      await poll()
    }
    recover.current=async failure=>{
      const {operation,state}=failure
      if(busy.has(operation))return
      busy.add(operation)
      render()
      try{
        if(state==='truncated'||state==='ended'){
          if(operation==='terminal.submitReview'){
            drafts.delete(scopeKey)
            pending.delete(scopeKey)
            setReview(undefined)
          }
          clear(operation)
        }
        else if(operation==='terminal.open')await start(failure)
        else if(operation==='clipboard.writeText')await copy(lastCopy)
        else if(state==='unknown'||state==='closing')await check(failure)
        else if(operation==='terminal.read')await poll(failure.cause==='invalidCursor')
        else if(operation==='terminal.resize')await resize(true)
        else{
          pending.delete(scopeKey)
          if(failure.consumed){drafts.delete(scopeKey);setReview(undefined)}
          clear(operation)
        }
      }finally{
        busy.delete(operation)
        render()
        if(!issues.has(operation))restore()
      }
    }
    void start()
    return ()=>{
      active=false
      if(id&&reading)void send(command('terminal.cancelRead',scope,{id,reader})).catch(()=>{})
      unsubscribe();unsubscribeProfile();observer.disconnect();input.dispose();resized.dispose();disposeInteractions();emulator.dispose()
    }
  },[destination,terminalId])
  return <div className="terminal-view">{review!==undefined && <label className="terminal-review">{t('commandToReview')}
    <Textarea wrapped ref={reviewRef} readOnly={locked} spellCheck={false} value={review} onChange={e=>{
      setReview(e.target.value)
      drafts.set(JSON.stringify([destination,terminalId]),e.target.value)
    }} onKeyDown={e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!locked)submit.current(review)}
    }}/><small className="field-hint">{locked?t('shellReviewLocked'):t('terminalInputShortcuts',shortcut("review.submit","Enter"),shortcut("review.newline","Shift+Enter"))}</small></label>}
    <section ref={host} className="terminal-host" aria-label={t('interactiveTerminal')}/>
    {failures.length>0&&<div className="terminal-feedback">{failures.map(failure=>
      <TerminalViewIssue text={failure.consumed?review:undefined} key={failure.operation} {...failure} recover={()=>void recover.current(failure)}/>)}</div>}
    {status && <p role="status">{status}</p>}</div>
}

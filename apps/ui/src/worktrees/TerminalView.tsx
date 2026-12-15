import { shortcut } from '../settings/keyboard'
import { onAppearance,colorOf } from '../settings/appearance'
import { t } from '../settings/text'
import { appError } from "@mirai/contracts"
import { useContext, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { command, isRecord, type Data, type Target } from '@mirai/contracts'
import { SessionDefaultsContext } from '../sessions/defaults'
import '@xterm/xterm/css/xterm.css'
import { ConfirmDialog } from '../ui/Dialog'
import { errorText } from '../ui/useAction'

/** The terminal's colors, read from the theme tokens so xterm matches the rest of the window. */
function terminalTheme() {
  const token=colorOf
  const keys=['black','red','green','yellow','blue','magenta','cyan','white','brightBlack','brightRed','brightGreen','brightYellow','brightBlue','brightMagenta','brightCyan','brightWhite']
  return {...Object.fromEntries(keys.map((k,i)=>[k,token('--ansi-'+i)])),background:token('--terminal-bg'),foreground:token('--terminal-fg'),cursor:token('--terminal-cursor'),selectionBackground:token('--terminal-selection')}
}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
type Claude={pid:number;endedAt?:number}

/** The terminal's Claude Code, as `terminal.list` reports it. */
async function claudeOf(target:Target,id:string):Promise<Claude|undefined> {
  const {terminals}=await window.mirai!.command(command('terminal.list',target))
  const item=Array.isArray(terminals) ? terminals.filter(isRecord).find(t=>t.id===id) : undefined
  return isRecord(item?.claude) ? item.claude as Claude : undefined
}

/** "Continuar no chat": the Claude Code conversation of this terminal goes on in a new chat session. */
function ContinueInChat({target,id,onChat}:{target:Target;id:string;onChat?:(target:Target)=>void}) {
  const defaults=useContext(SessionDefaultsContext)
  const [claude,setClaude]=useState<Claude>()
  const [busy,setBusy]=useState(false),[confirming,setConfirming]=useState(false),[error,setError]=useState('')
  const destination=JSON.stringify(target)
  useEffect(()=>{
    let active=true,timer:ReturnType<typeof setTimeout>
    const scope=JSON.parse(destination) as Target
    async function refresh(){
      try { const found=await claudeOf(scope,id); if(active)setClaude(found) } catch { /* the terminal view shows terminal errors */ }
      if(active)timer=setTimeout(()=>void refresh(),1000)
    }
    void refresh()
    return ()=>{active=false;clearTimeout(timer)}
  },[destination,id])
  const adopt=()=>window.mirai!.command(command('chat.adopt',target,{terminalId:id,accessMode:defaults.accessMode}))
  async function attempt(run:()=>Promise<Data>) {
    setBusy(true);setError('')
    try {
      const result=await run()
      if(isRecord(result.target))onChat?.(result.target as Target)
    } catch(err) {
      const message=errorText(err)
      if(message.includes('claude_running'))setConfirming(true)
      else setError(message)
    } finally {setBusy(false)}
  }
  // Ctrl+C twice ends Claude Code's interactive prompt; the chat waits for the process to end.
  async function end() {
    setConfirming(false)
    await attempt(async()=>{
      for(const _ of [1,2]){await window.mirai!.command(command('terminal.write',target,{id,input:'\x03'}));await wait(400)}
      for(let tries=0;tries<40;tries++){
        const found=await claudeOf(target,id)
        if(!found || found.endedAt)return adopt()
        await wait(250)
      }
      throw appError('claudeIsStillRunningInTheTerminal')
    })
  }
  if(!claude && !error)return null
  return <div className="terminal-claude">
    {claude && <><span>{claude.endedAt ? t('claudeTerminalConversation') : t('claudeRunningInTerminal')}</span>
      <button type="button" className="primary" disabled={busy} onClick={()=>void attempt(adopt)}>{busy ? t('openingProject') : t('continueInChat')}</button></>}
    {error && <p role="alert">{error}</p>}
    {confirming && <ConfirmDialog title={t('confirmContinueTerminalInChat')} confirm={t('endAndContinue')}
      onClose={()=>setConfirming(false)} onConfirm={()=>void end()}>
      <p>{t('continueTerminalInChatWarning')}</p>
    </ConfirmDialog>}
  </div>
}

export default function TerminalView({target,terminalId,focused=true,onChat}:{target:Target;terminalId?:string;focused?:boolean;onChat?:(target:Target)=>void}) {
  const host = useRef<HTMLElement>(null)
  const focusOnOpen = useRef(focused)
  focusOnOpen.current=focused
  const [opened,setOpened]=useState(terminalId)
  const [review,setReview]=useState<string>()
  const reviewRef=useRef<HTMLTextAreaElement>(null)
  const [status,setStatus] = useState('')
  const destination=JSON.stringify(target)
  useEffect(()=>{
    const scope=JSON.parse(destination) as Target
    if (!host.current) return
    let active=true
    let timer: ReturnType<typeof setTimeout>
    const reader = crypto.randomUUID()
    let retry = 250
    let id:unknown
    let after=0, firstRead=true
    Terminal.strings.promptLabel=t('terminalInput')
    const emulator = new Terminal({disableStdin:true,screenReaderMode:true,fontSize:14,theme:terminalTheme()})
    const unsubscribe=onAppearance(()=>{emulator.options.theme=terminalTheme()})
    const fit = new FitAddon()
    emulator.loadAddon(fit)
    emulator.open(host.current)
    // The bundled mono face loads on demand; xterm measures its cells again when the family changes.
    const mono=getComputedStyle(document.documentElement).getPropertyValue('--mono').trim()
    if(mono) void document.fonts.load(`14px ${mono}`).then(()=>{if(active){emulator.options.fontFamily=mono;fit.fit()}},()=>{})
    const api = (action:string,payload:Data={})=>window.mirai!.command(command(action,scope,{id,...payload}))
    const onError = (error:unknown)=>{if(active) setStatus(errorText(error))}
    async function poll() {
      try {
        const result = await api('terminal.read',{after, reader, wait: !firstRead})
        if (!active) return
        if(firstRead && typeof result.review==='string'){
          setReview(result.review)
          requestAnimationFrame(()=>{if(active && focusOnOpen.current)reviewRef.current?.focus()})
        }
        // Replaying ConPTY's device queries must not type xterm's answers into the live shell.
        if (firstRead) {
          const enableInput=()=>{if(active) emulator.options.disableStdin=false}
          if (result.output) emulator.write(String(result.output),enableInput)
          else enableInput()
        } else if (result.output) emulator.write(String(result.output))
        firstRead=false
        retry=250; setStatus('')
        after=Number(result.end)
        if (result.exitCode !== undefined) {setStatus(t('terminalExitPrefix')+result.exitCode+')');return}
        void poll()
      } catch(error) {
        if (!active) return
        onError(error)
        timer=setTimeout(()=>void poll(),retry)
        retry=Math.min(retry*2,5000)
      }
    }
    const resize = ()=>{if (id && active) void api('terminal.resize',{cols:emulator.cols,rows:emulator.rows}).catch(onError)}
    const resized = emulator.onResize(resize)
    const observer = new ResizeObserver(()=>{if(active) fit.fit()})
    observer.observe(host.current)
    let writes=Promise.resolve()
    const input = emulator.onData(input=>{
      if(id) writes=writes.then(async()=>{await api('terminal.write',{input})}).catch(onError)
    })
    void (terminalId ? Promise.resolve({id:terminalId}) : api('terminal.open')).then(session=>{
      if (!active) return
      id=session.id
      setOpened(String(session.id))
      fit.fit(); resize()
      if(focusOnOpen.current)emulator.focus()
      void poll()
    }).catch(onError)
    return ()=>{
      active=false;clearTimeout(timer)
      if (id) void api('terminal.cancelRead', { reader }).catch(() => {})
      unsubscribe();observer.disconnect();input.dispose();resized.dispose();emulator.dispose()
    }
  },[destination,terminalId])
  async function submit(){
    if(review===undefined || !terminalId)return
    try{
      await window.mirai!.command(command('terminal.submitReview',target,{id:terminalId,input:review}))
      setReview(undefined);host.current?.querySelector('textarea')?.focus()
    }catch(err){setStatus(errorText(err))}
  }
  return <div className="terminal-view">{opened && <ContinueInChat target={target} id={opened} onChat={onChat}/>}{review!==undefined && <label className="terminal-review">{t('commandToReview')}
    <textarea ref={reviewRef} spellCheck={false} value={review} onChange={e=>setReview(e.target.value)} onKeyDown={e=>{
      if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void submit()}
    }}/><small className="field-hint">{t('terminalInputShortcuts',shortcut("review.submit","Enter"),shortcut("review.newline","Shift+Enter"))}</small></label>}<section ref={host} className="terminal-host" aria-label={t('interactiveTerminal')}/>
    {status && <p role="status">{status}</p>}</div>
}

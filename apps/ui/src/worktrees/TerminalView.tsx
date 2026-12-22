import { Textarea } from '../ui'
import {profile,observeProfile} from "../settings/profile"
import { shortcut } from '../settings/keyboard'
import { onAppearance,colorOf } from '../settings/appearance'
import { t } from '../settings/text'
import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { terminalInteractions } from './terminalInteractions'
import { command, type Data, type Target } from '@mirai/contracts'
import '@xterm/xterm/css/xterm.css'
import { errorText } from '../ui/useAction'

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
    function applyFont(){const {values}=profile();emulator.options.fontFamily=String(values["terminal.integrated.fontFamily"]||mono);emulator.options.fontSize=Number(values["terminal.integrated.fontSize"]);fit.fit()}
    applyFont()
    const unsubscribeProfile=observeProfile(()=>{
      const {values}=profile()
      if(emulator.options.fontFamily!==String(values["terminal.integrated.fontFamily"]||mono)||emulator.options.fontSize!==Number(values["terminal.integrated.fontSize"]))applyFont()
    })
    if(mono)void document.fonts.load(`14px ${mono}`).then(()=>{if(active)applyFont()},()=>{})
    const api = (action:string,payload:Data={})=>window.mirai!.command(command(action,scope,{id,...payload}))
    const onError = (error:unknown)=>{if(active) setStatus(errorText(error))}
    const disposeInteractions = terminalInteractions(emulator, onError)
    async function poll() {
      try {
        const result = await api('terminal.read',{after, reader, wait: !firstRead})
        if (!active) return
        if(firstRead && typeof result.review==='string'){
          setReview(result.review)
          requestAnimationFrame(()=>{if(active && focusOnOpen.current)reviewRef.current?.focus()})
        }
        if (firstRead) {
          // Replaying old device queries should not send their replies to the live shell.
          const enableInput=()=>{if(active) emulator.options.disableStdin=false}
          if (result.output) emulator.write(String(result.output),enableInput)
          else enableInput()
        } else if(result.output)emulator.write(String(result.output))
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
      fit.fit(); resize()
      if(focusOnOpen.current)emulator.focus()
      void poll()
    }).catch(onError)
    return ()=>{
      active=false;clearTimeout(timer)
      if (id) void api('terminal.cancelRead', { reader }).catch(() => {})
      unsubscribe();unsubscribeProfile();observer.disconnect();input.dispose();resized.dispose();disposeInteractions();emulator.dispose()
    }
  },[destination,terminalId])
  async function submit(){
    if(review===undefined || !terminalId)return
    try{
      await window.mirai!.command(command('terminal.submitReview',target,{id:terminalId,input:review}))
      setReview(undefined);host.current?.querySelector('textarea')?.focus()
    }catch(err){setStatus(errorText(err))}
  }
  return <div className="terminal-view">{review!==undefined && <label className="terminal-review">{t('commandToReview')}
    <Textarea wrapped ref={reviewRef} spellCheck={false} value={review} onChange={e=>setReview(e.target.value)} onKeyDown={e=>{
      if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void submit()}
    }}/><small className="field-hint">{t('terminalInputShortcuts',shortcut("review.submit","Enter"),shortcut("review.newline","Shift+Enter"))}</small></label>}<section ref={host} className="terminal-host" aria-label={t('interactiveTerminal')}/>
    {status && <p role="status">{status}</p>}</div>
}

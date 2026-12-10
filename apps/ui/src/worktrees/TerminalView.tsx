import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { command, type Data, type Target } from '@mirai/contracts'
import '@xterm/xterm/css/xterm.css'

export default function TerminalView({target,terminalId}:{target:Target;terminalId?:string}) {
  const host = useRef<HTMLElement>(null)
  const [review,setReview]=useState<string>()
  const reviewRef=useRef<HTMLTextAreaElement>(null)
  const [status,setStatus] = useState('')
  const destination=JSON.stringify(target)
  useEffect(()=>{
    const scope=JSON.parse(destination) as Target
    if (!host.current) return
    let active=true
    let timer: ReturnType<typeof setTimeout>
    let id:unknown
    let after=0, firstRead=true
    Terminal.strings.promptLabel='Entrada do terminal'
    const emulator = new Terminal({disableStdin:true,screenReaderMode:true,fontSize:14,theme:{background:'#111416',foreground:'#ecedee'}})
    const fit = new FitAddon()
    emulator.loadAddon(fit)
    emulator.open(host.current)
    const api = (action:string,payload:Data={})=>window.mirai!.command(command(action,scope,{id,...payload}))
    const onError = (error:unknown)=>{if(active) setStatus(String(error))}
    async function poll() {
      try {
        const result = await api('terminal.read',{after})
        if (!active) return
        if(firstRead && typeof result.review==='string'){
          setReview(result.review);requestAnimationFrame(()=>reviewRef.current?.focus())
        }
        firstRead=false
        if (result.output) emulator.write(String(result.output))
        after=Number(result.end)
        if (result.exitCode !== undefined) {setStatus('Terminal encerrado ('+result.exitCode+')');return}
        timer=setTimeout(()=>void poll(),100)
      } catch(error) {onError(error)}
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
      emulator.options.disableStdin=false
      fit.fit(); resize(); emulator.focus()
      void poll()
    }).catch(onError)
    return ()=>{
      active=false;clearTimeout(timer);observer.disconnect();input.dispose();resized.dispose();emulator.dispose()
    }
  },[destination,terminalId])
  async function submit(){
    if(review===undefined || !terminalId)return
    try{
      await window.mirai!.command(command('terminal.submitReview',target,{id:terminalId,input:review}))
      setReview(undefined);host.current?.querySelector('textarea')?.focus()
    }catch(err){setStatus(String(err))}
  }
  return <div className="terminal-view">{review!==undefined && <label className="terminal-review">Comando para revisar
    <textarea ref={reviewRef} spellCheck={false} value={review} onChange={e=>setReview(e.target.value)} onKeyDown={e=>{
      if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void submit()}
    }}/><small>Enter executa. Shift+Enter insere uma linha.</small></label>}<section ref={host} className="terminal-host" aria-label="Terminal interativo"/>
    {status && <p role="status">{status}</p>}</div>
}

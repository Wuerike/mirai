import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { command, type Data, type Target } from '@mirai/contracts'
import '@xterm/xterm/css/xterm.css'

export default function TerminalView({target}:{target:Target}) {
  const host = useRef<HTMLElement>(null)
  const [status,setStatus] = useState('')
  useEffect(()=>{
    if (!host.current) return
    let active=true
    let timer: ReturnType<typeof setTimeout>
    let id:unknown
    let after=0
    Terminal.strings.promptLabel='Entrada do terminal'
    const emulator = new Terminal({disableStdin:true,screenReaderMode:true,fontSize:14,theme:{background:'#111416',foreground:'#ecedee'}})
    const fit = new FitAddon()
    emulator.loadAddon(fit)
    emulator.open(host.current)
    const api = (action:string,payload:Data={})=>window.mirai!.command(command(action,target,{id,...payload}))
    const onError = (error:unknown)=>{if(active) setStatus(String(error))}
    async function poll() {
      try {
        const result = await api('terminal.read',{after})
        if (!active) return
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
    const input = emulator.onData(input=>{if (id) void api('terminal.write',{input}).catch(onError)})
    void api('terminal.open').then(session=>{
      if (!active) return
      id=session.id
      emulator.options.disableStdin=false
      fit.fit(); resize(); emulator.focus()
      void poll()
    }).catch(onError)
    return ()=>{
      active=false;clearTimeout(timer);observer.disconnect();input.dispose();resized.dispose();emulator.dispose()
    }
  },[target])
  return <div className="terminal-view"><section ref={host} className="terminal-host" aria-label="Terminal interativo"/>
    {status && <p role="status">{status}</p>}</div>
}

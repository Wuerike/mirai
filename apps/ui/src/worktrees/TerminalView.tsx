import { useContext, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { command, isRecord, type Data, type Target } from '@mirai/contracts'
import { SessionDefaultsContext } from '../sessions/defaults'
import '@xterm/xterm/css/xterm.css'

const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
type Claude={pid:number;endedAt?:number}

/** The terminal's Claude Code, as `terminal.list` reports it. */
async function claudeOf(target:Target,id:string):Promise<Claude|undefined> {
  const {terminals}=await window.mirai!.command(command('terminal.list',target))
  const item=Array.isArray(terminals) ? terminals.filter(isRecord).find(t=>t.id===id) : undefined
  return isRecord(item?.claude) ? item.claude as Claude : undefined
}

function ConfirmEnd({close,confirm}:{close:()=>void;confirm:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} className="lifecycle rewind-dialog" aria-label="Continuar no chat" onCancel={close}>
    <h2>Encerrar o Claude no terminal e continuar no chat?</h2>
    <p>O Claude Code ainda roda neste terminal. O Mirai envia Ctrl+C para encerrá-lo e abre a conversa numa sessão nova.</p>
    <div className="rewind-actions"><button type="button" onClick={close}>Cancelar</button>
      <button type="button" className="home-primary" onClick={confirm}>Encerrar e continuar</button></div>
  </dialog>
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
      const message=String(err).replace(/^Error: /,'')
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
      throw Error('O Claude continua rodando no terminal')
    })
  }
  if(!claude && !error)return null
  return <div className="terminal-claude">
    {claude && <><span>{claude.endedAt ? 'Conversa do Claude Code neste terminal' : 'Claude Code rodando neste terminal'}</span>
      <button type="button" disabled={busy} onClick={()=>void attempt(adopt)}>{busy ? 'Abrindo…' : 'Continuar no chat'}</button></>}
    {error && <p role="alert">{error}</p>}
    {confirming && <ConfirmEnd close={()=>setConfirming(false)} confirm={()=>void end()}/>}
  </div>
}

export default function TerminalView({target,terminalId,onChat}:{target:Target;terminalId?:string;onChat?:(target:Target)=>void}) {
  const host = useRef<HTMLElement>(null)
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
      setOpened(String(session.id))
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
  return <div className="terminal-view">{opened && <ContinueInChat target={target} id={opened} onChat={onChat}/>}{review!==undefined && <label className="terminal-review">Comando para revisar
    <textarea ref={reviewRef} spellCheck={false} value={review} onChange={e=>setReview(e.target.value)} onKeyDown={e=>{
      if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void submit()}
    }}/><small>Enter executa. Shift+Enter insere uma linha.</small></label>}<section ref={host} className="terminal-host" aria-label="Terminal interativo"/>
    {status && <p role="status">{status}</p>}</div>
}

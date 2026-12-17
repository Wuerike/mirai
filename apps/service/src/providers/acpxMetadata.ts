import { appError,isRecord,type Data } from '@mirai/contracts'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mapAcpLines } from './acpxInput'

export class AcpxMetadata {
  private connection?:ChildProcess
  private pending=new Map<string,{resolve:()=>void;reject:(error:Error)=>void}>()

  attach(child:ChildProcess,discard?:(message:Data)=>boolean){
    if(!child.stdin||!child.stdout)return child
    this.connection=child
    const stream=child.stdout
    const output=mapAcpLines(message=>{
      if(isRecord(message)&&discard?.(message))return undefined
      const id=isRecord(message)&&typeof message.id==='string'?message.id:undefined
      if(!id)return message
      const task=this.pending.get(id)
      if(!task)return message
      this.pending.delete(id)
      if(isRecord(message)&&isRecord(message.error))task.reject(appError('agentTerminalOriginUnavailable'))
      else task.resolve()
      return undefined
    })
    stream.on('error',error=>output.destroy(error))
    stream.pipe(output)
    child.stdout=output
    child.once('exit',()=>{
      if(this.connection!==child)return
      this.connection=undefined
      for(const task of this.pending.values())task.reject(appError('agentTerminalOriginUnavailable'))
      this.pending.clear()
    })
    return child
  }

  setTitle(sessionId:string,title:string){
    return this.request('session/set_title',{sessionId,title})
  }

  answerQuestion(id:string,answers?:Record<string,string>){
    return this.request('_mirai/answer',{id,answers})
  }

  refreshCommands(sessionId:string){
    return this.request('_mirai/reload_commands',{sessionId})
  }

  private async request(method:string,params:Data){
    const input=this.connection?.stdin
    if(!input||input.destroyed)throw appError('agentTerminalOriginUnavailable')
    const id=`mirai-control-${randomUUID()}`
    let timer:ReturnType<typeof setTimeout>|undefined
    try {
      await new Promise<void>((resolve,reject)=>{
        this.pending.set(id,{resolve,reject})
        timer=setTimeout(()=>reject(appError('agentTerminalOriginUnavailable')),8000)
        input.write(`${JSON.stringify({jsonrpc:'2.0',id,method,params})}\n`)
      })
    } finally {
      clearTimeout(timer)
      this.pending.delete(id)
    }
  }
}

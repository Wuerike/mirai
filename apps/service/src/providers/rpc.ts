import type {ChildProcessWithoutNullStreams} from 'node:child_process'
import {createInterface} from 'node:readline'
import {appError,type ApplicationError,isRecord,type Data,type Message} from '@mirai/contracts'

export type AgentLaunch=(cwd:string)=>{cwd:string;child:ChildProcessWithoutNullStreams;distribution?:string}
type RpcId=number|string

export class RpcRequestError extends Error {
  constructor(message:string,readonly code?:number,readonly data?:unknown){super(message)}
}

/** Provider JSON-RPC uses a private stdio connection with line or Content-Length framing. */
export class LineRpc {
  private sequence=0
  private pending=new Map<number,{resolve:(result:Data)=>void;reject:(err:Error)=>void}>()
  private ended=false
  private readonly exited:Promise<void>
  constructor(private child:ChildProcessWithoutNullStreams,private name:string,
    receive:(method:string,params:Data,id?:RpcId)=>Promise<Data|void>,
    disconnected:(message:string,issue?:Message)=>void,private jsonrpc=true,private framing:'lines'|'length'='lines') {
    this.exited=new Promise(resolve=>child.once('close',()=>resolve()))
    // Drain stderr without retaining prompts, tokens or account information.
    child.stderr.resume()
    const fail=(reason:ApplicationError)=>{
      if(this.ended)return
      this.close(reason)
      disconnected(reason.message,reason.issue)
    }
    child.once('error',e=>fail(appError('agentUnavailableDetail',name,e.message)))
    child.stdin.on('error',()=>fail(appError('agentDisconnected',name)))
    child.once('exit',code=>fail(appError('agentExited',name,code)))
    const receiveFrame=(line:string)=>{
      if(this.ended)return
      let frame:unknown
      try{frame=JSON.parse(line)}catch{return fail(appError('agentInvalidReply',name))}
      if(!isRecord(frame))return
      const id=typeof frame.id==='number'||typeof frame.id==='string'?frame.id:undefined
      if(typeof frame.method==='string'){
        void receive(frame.method,isRecord(frame.params)?frame.params:{},id).then(result=>{
          if(id!==undefined)this.write({id,result:result??{}})
        },error=>{if(id!==undefined)this.write({id,error:{code:-32603,message:String(error)}})}).catch(()=>{})
      }else if(typeof id==='number'){
        const task=this.pending.get(id)
        this.pending.delete(id)
        if(isRecord(frame.error))task?.reject(new RpcRequestError(name+': '+String(frame.error.message),
          typeof frame.error.code==='number'?frame.error.code:undefined,frame.error.data))
        else task?.resolve(isRecord(frame.result)?frame.result:{})
      }
    }
    if(this.framing==='lines'){
      const lines=createInterface({input:child.stdout})
      lines.on('error',()=>fail(appError('agentDisconnected',name)))
      lines.on('line',receiveFrame)
    }else {
      let buffer=Buffer.alloc(0)
      const invalid=()=>fail(appError('agentInvalidReply',name))
      child.stdout.on('error',()=>fail(appError('agentDisconnected',name)))
      child.stdout.on('data',(chunk:Buffer)=>{
        buffer=Buffer.concat([buffer,chunk])
        while(!this.ended){
          const separator=buffer.indexOf('\r\n\r\n')
          if(separator<0){if(buffer.length>8192)invalid();return}
          const header=buffer.subarray(0,separator).toString('ascii')
          const lengths=[...header.matchAll(/^Content-Length:\s*(\d+)\r?$/gim)]
          const size=Number(lengths[0]?.[1]),start=separator+4,end=start+size
          if(separator>8192||lengths.length!==1||!Number.isSafeInteger(size)||size<1||size>16*1024*1024){invalid();return}
          if(buffer.length<end)return
          const body=buffer.subarray(start,end).toString('utf8')
          buffer=buffer.subarray(end)
          receiveFrame(body)
        }
      })
    }
  }
  private write(frame:Data){
    if(this.ended)throw appError('agentDisconnected',this.name)
    const body=JSON.stringify({...this.jsonrpc?{jsonrpc:'2.0'}:{},...frame})
    this.child.stdin.write(this.framing==='length'?`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`:`${body}\n`)
  }
  notify(method:string,params?:Data){this.write({method,params})}
  request(method:string,params:Data,timeout?:number):Promise<Data>{
    const id=++this.sequence
    return new Promise((resolve,reject)=>{
      this.write({method,params,id})
      const timer=timeout===undefined?undefined:setTimeout(()=>{
        this.pending.delete(id)
        reject(appError('agentDisconnected',this.name))
      },timeout)
      this.pending.set(id,{resolve:result=>{clearTimeout(timer);resolve(result)},reject:error=>{clearTimeout(timer);reject(error)}})
    })
  }
  async closeAndWait({graceful=false}:{graceful?:boolean}={}) {
    this.close(undefined,graceful)
    const timeout=setTimeout(()=>this.child.kill('SIGKILL'),3000)
    timeout.unref()
    try { await this.exited } finally { clearTimeout(timeout) }
  }

  close(reason:Error=appError('connectionClosed'),graceful=false){
    if(this.ended)return
    this.ended=true
    for(const task of this.pending.values())task.reject(reason)
    this.pending.clear()
    this.child.stdin.end()
    if(!graceful){this.child.kill();return}
    // Closing stdin lets the agent flush its profile and release its writer.
    // On Windows kill() terminates the process without running exit handlers.
    const terminate=setTimeout(()=>{
      if(this.child.exitCode===null&&this.child.signalCode===null)this.child.kill()
    },750)
    terminate.unref()
    void this.exited.then(()=>clearTimeout(terminate))
  }
}

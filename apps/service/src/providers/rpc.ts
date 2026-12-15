import type {ChildProcessWithoutNullStreams} from 'node:child_process'
import {createInterface} from 'node:readline'
import {appError,type ApplicationError,isRecord,type Data,type Message} from '@mirai/contracts'

export type AgentLaunch=(cwd:string)=>{cwd:string;child:ChildProcessWithoutNullStreams;distribution?:string}
type RpcId=number|string

export class RpcRequestError extends Error {
  constructor(message:string,readonly code?:number){super(message)}
}

/** Codex and ACP use one JSON object per line on a private stdio connection. */
export class LineRpc {
  private sequence=0
  private pending=new Map<number,{resolve:(result:Data)=>void;reject:(err:Error)=>void}>()
  private ended=false
  constructor(private child:ChildProcessWithoutNullStreams,private name:string,
    receive:(method:string,params:Data,id?:RpcId)=>Promise<Data|void>,
    disconnected:(message:string,issue?:Message)=>void,private jsonrpc=true) {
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
    const lines=createInterface({input:child.stdout})
    lines.on('error',()=>fail(appError('agentDisconnected',name)))
    lines.on('line',line=>{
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
        if(isRecord(frame.error))task?.reject(new RpcRequestError(name+': '+String(frame.error.message),typeof frame.error.code==='number'?frame.error.code:undefined))
        else task?.resolve(isRecord(frame.result)?frame.result:{})
      }
    })
  }
  private write(frame:Data){
    if(this.ended)throw appError('agentDisconnected',this.name)
    this.child.stdin.write(JSON.stringify({...this.jsonrpc?{jsonrpc:'2.0'}:{},...frame})+'\n')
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
  close(reason:Error=appError('connectionClosed')){
    if(this.ended)return
    this.ended=true
    for(const task of this.pending.values())task.reject(reason)
    this.pending.clear()
    this.child.stdin.end()
    this.child.kill()
  }
}

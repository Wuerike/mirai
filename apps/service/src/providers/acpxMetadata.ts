import { appError,isRecord,type Data } from '@mirai/contracts'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { acpOutputLimit,mapAcpLines } from './acpxInput'

export class AcpxMetadata {
  private connection?:ChildProcess
  private pending=new Map<string,{resolve:(value:Data)=>void;reject:(error:Error)=>void}>()

  attach(child:ChildProcess){
    if(!child.stdin||!child.stdout)return child
    this.connection=child
    const stream=child.stdout
    const output=mapAcpLines(message=>{
      const id=isRecord(message)&&typeof message.id==='string'?message.id:undefined
      if(!id)return message
      const task=this.pending.get(id)
      if(!task)return message
      this.pending.delete(id)
      if(isRecord(message)&&isRecord(message.error))task.reject(appError('claudeControlOperationFailed'))
      else task.resolve(isRecord(message)&&isRecord(message.result)?message.result:{})
      return undefined
    },acpOutputLimit)
    stream.on('error',error=>output.destroy(error))
    stream.pipe(output)
    child.stdout=output
    child.once('exit',()=>{
      if(this.connection!==child)return
      this.connection=undefined
      for(const task of this.pending.values())task.reject(appError('claudeControlOperationFailed'))
      this.pending.clear()
    })
    return child
  }

  answerQuestion(id:string,answers?:Record<string,string>){
    return this.request('_mirai/answer',{id,answers})
  }

  refreshCommands(sessionId:string){
    return this.request('_mirai/reload_commands',{sessionId})
  }

  async skillFiles(sessionId:string){
    const {skills}=await this.request('_mirai/skill_files',{sessionId})
    const files=new Map<string,{path?:string}>()
    if(Array.isArray(skills))for(const skill of skills){
      if(isRecord(skill)&&typeof skill.name==='string')
        files.set(skill.name,typeof skill.path==='string'?{path:skill.path}:{})
    }
    return files
  }

  async mcpServers(sessionId:string){
    const {servers}=await this.request('_mirai/mcp_servers',{sessionId})
    if(!Array.isArray(servers))throw appError('claudeControlOperationFailed')
    return servers.filter(isRecord).flatMap(server=>typeof server.name==='string'?[{
      name:server.name,state:typeof server.state==='string'?server.state:undefined,
      tools:Array.isArray(server.tools)?server.tools.filter(isRecord).flatMap(tool=>
        typeof tool.name==='string'?[{name:tool.name,description:typeof tool.description==='string'?tool.description:undefined,readOnly:false}]:[]):[],
    }]:[])
  }

  private async request(method:string,params:Data){
    const input=this.connection?.stdin
    if(!input||input.destroyed)throw appError('claudeControlOperationFailed')
    const id=`mirai-control-${randomUUID()}`
    let timer:ReturnType<typeof setTimeout>|undefined
    try {
      return await new Promise<Data>((resolve,reject)=>{
        this.pending.set(id,{resolve,reject})
        timer=setTimeout(()=>reject(appError('claudeControlOperationFailed')),8000)
        input.write(`${JSON.stringify({jsonrpc:'2.0',id,method,params})}\n`)
      })
    } finally {
      clearTimeout(timer)
      this.pending.delete(id)
    }
  }
}

import {appError,isRecord,type Data} from '@mirai/contracts'
import {AcpxConversation} from './acpx'
import {acpxProgram} from './acpxProgram'
import {resolveAgentProgram} from './program'
import type {Permissions,ProviderEvent} from './provider'

export class AntigravityAcpx extends AcpxConversation {
  readonly reopenOnAccessChange=true
  private replay=new Map<string,{id:string;text:string}[]>()

  constructor(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions,
    source=(path:string)=>resolveAgentProgram('antigravity',path)){
    super(cwd,'antigravity',emit,async options=>{
      const program=await source(cwd)
      options.signal?.throwIfAborted()
      return acpxProgram(program,['acp'])
    },permissions)
  }

  protected override checkTurn(){
    // Local allow rules can bypass ACP permission requests, including in summary sessions.
    const access=this.access()
    if(access.mediated||access.mode!=='full-access')throw appError('antigravityPermissions')
  }

  protected override observeSessionUpdate(session:string,update:Data){
    if(this.thread||update.sessionUpdate!=='user_message_chunk'||!isRecord(update.content))return
    const {type,text}=update.content
    if(type!=='text'||typeof text!=='string'||!text.trim())return
    const messages=this.replay.get(session)??[]
    messages.push({id:String(update.messageId??messages.length),text})
    this.replay.set(session,messages)
  }

  override async history(thread:string){
    const recent=await super.history(thread)
    return [...this.userHistory(this.replay.get(thread)??[]),...recent]
  }
}

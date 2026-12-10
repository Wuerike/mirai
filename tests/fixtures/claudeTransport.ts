import { randomUUID } from 'node:crypto'
import { PassThrough } from 'node:stream'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import type { ClaudeTransport } from '../../apps/service/src/providers/claude'
import type { Options, Query, SessionMessage } from '@anthropic-ai/claude-agent-sdk'

export function claudeTransport() {
  const options:Options[]=[],messages:SessionMessage[]=[]
  let client:Client
  const fixture:ClaudeTransport={
    query:({prompt,options:configuration={}})=>{
      options.push(configuration)
      const thread=(configuration.resume ?? configuration.sessionId)!
      const output=new PassThrough({objectMode:true})
      const stream=output as unknown as Query
      const current=new Client({name:'teste',version:'1'})
      stream.initializationResult=async()=>{
        const server=configuration.mcpServers!.mirai
        if(server.type!=='sdk') throw Error('MCP do SDK ausente')
        const [a,b]=InMemoryTransport.createLinkedPair()
        await Promise.all([current.connect(a),server.instance.connect(b)])
        client=current
        return {} as Awaited<ReturnType<Query['initializationResult']>>
      }
      stream.setPermissionMode=async mode=>{
        if(mode!==configuration.permissionMode) throw Error('Modo do processo divergente')
        return {mode}
      }
      stream.close=()=>{output.end()}
      void (async()=>{
        if(typeof prompt==='string') throw Error('Esperado streaming de entrada')
        for await(const input of prompt) {
          const msg={...input,session_id:thread,uuid:input.uuid!}
          messages.push({...msg,parent_agent_id:null})
          output.write({...msg,isReplay:true})
          const text=String(input.message.content)
          const call=async(name:string,args:Record<string,unknown>)=>{
            const result=await current.callTool({name,arguments:args,_meta:{'claudecode/toolUseId':randomUUID()}})
            return (result.content as {text:string}[])[0].text
          }
          let response=text
          if(text.startsWith('delegar ')) response=await call('mirai_delegate',JSON.parse(text.slice(8)))
          if(text.startsWith('encaminhar ')) response=await call('mirai_forward',JSON.parse(text.slice(11)))
          if(text.startsWith('arquivo ')) response=await call('mirai_file',JSON.parse(text.slice(8)))
          if(text==='pergunta do contrato') response=await call('mirai_ask',{question:'Qual o dado?'})
          if(text.startsWith('confirmação ') || text==='orientação correta') response=await call('mirai_result',{result:text})
          if(output.writableEnded) break
          const reply={type:'assistant',session_id:thread,uuid:randomUUID(),message:{content:[{type:'text',text:response}]}}
          output.write({...reply,session_id:randomUUID()})
          output.write({...reply,uuid:randomUUID(),user_message_uuid:randomUUID(),message:{content:[{type:'text',text:'turno anterior'}]}})
          output.write(reply)
          output.write(reply)
          output.write({type:'result',session_id:thread,uuid:randomUUID(),subtype:'success',is_error:false})
        }
      })()
      return stream
    },
    getSessionMessages:async id=>messages.filter(m=>m.session_id===id),
  }
  return Object.assign(fixture,{options,list:async()=>(await client.listTools()).tools,call:(name:string,args:Record<string,unknown>)=>client.callTool({name,arguments:args})})
}

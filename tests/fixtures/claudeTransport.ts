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
      stream.initializationResult=async()=>{
        const server=configuration.mcpServers!.mirai
        if(server.type!=='sdk') throw Error('MCP do SDK ausente')
        const [a,b]=InMemoryTransport.createLinkedPair()
        const current=new Client({name:'teste',version:'1'})
        await Promise.all([current.connect(a),server.instance.connect(b)])
        client=current
        return {} as Awaited<ReturnType<Query['initializationResult']>>
      }
      stream.close=()=>{output.end()}
      void (async()=>{
        if(typeof prompt==='string') throw Error('Esperado streaming de entrada')
        for await(const input of prompt) {
          const msg={...input,session_id:thread,uuid:input.uuid!}
          messages.push({...msg,parent_agent_id:null})
          output.write({...msg,isReplay:true})
          output.write({type:'assistant',session_id:thread,uuid:randomUUID(),message:{content:[{type:'text',text:input.message.content}]}})
          output.write({type:'result',session_id:thread,uuid:randomUUID(),subtype:'success',is_error:false})
        }
      })()
      return stream
    },
    getSessionMessages:async id=>messages.filter(m=>m.session_id===id),
  }
  return Object.assign(fixture,{options,list:async()=>(await client.listTools()).tools,call:(name:string,args:Record<string,unknown>)=>client.callTool({name,arguments:args})})
}

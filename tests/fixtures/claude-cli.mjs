#!/usr/bin/env node
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

// A local CLI peer for the real Claude Agent SDK's stream-json transport.
function send(event) { process.stdout.write(JSON.stringify(event)+'\n') }
const session=process.argv.find(arg=>arg.startsWith('--session-id=') || arg.startsWith('--resume='))?.split('=')[1]
if(!session) throw Error('Identidade da sessão Claude ausente')
for await (const line of createInterface({input:process.stdin})) {
  const event=JSON.parse(line)
  if(event.type==='control_request' && event.request.subtype==='initialize') {
    send({type:'control_response',response:{request_id:event.request_id,subtype:'success',response:{
      commands:[],agents:[],models:[],output_style:'default',available_output_styles:['default'],account:{},
    }}})
  } else if(event.type==='control_request' && event.request.subtype==='set_permission_mode') {
    send({type:'control_response',response:{request_id:event.request_id,subtype:'success',response:{mode:event.request.mode}}})
  } else if(event.type==='user') {
    if(event.session_id!==session) throw Error('Destino de mensagem Claude inválido')
    const text=event.message.content
    send({...event,session_id:session,isReplay:true})
    send({type:'assistant',session_id:session,uuid:randomUUID(),parent_tool_use_id:null,
      message:{role:'assistant',content:[{type:'text',text:'Claude SDK · '+session+' · '+text}]}})
    send({type:'result',subtype:'success',session_id:session,uuid:randomUUID(),is_error:false,result:'',num_turns:1})
  }
}

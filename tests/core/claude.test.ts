import { expect, test } from 'vitest'
import { Claude } from '../../apps/service/src/providers/claude'
import { claudeTransport } from '../fixtures/claudeTransport'
import type { ProviderEvent } from '../../apps/service/src/providers/codex'
import { assignmentTools } from '../../apps/service/src/delegations/assign'

test('Claude inicia e retoma com ferramentas explícitas, reconhece o turno e consulta a transcrição', async () => {
  const fixture=claudeTransport(), events:ProviderEvent[]=[]
  const cwd='/atividade com espaço'
  const open=(id?:string)=>{
    const app=new Claude(cwd,event=>events.push(event),true,fixture)
    return app.open(id,assignmentTools,'Delegue a tarefa').then(thread=>({app,thread}))
  }
  const first=await open()
  try {
    const turn=await first.app.send(first.thread,'mensagem original','operação')
    await expect.poll(()=>events.filter(e=>e.kind==='message')).toEqual([{kind:'message',threadId:first.thread,turnId:turn,text:'mensagem original'}])
    expect(await first.app.history(first.thread)).toMatchObject([{id:turn,items:[{type:'userMessage',content:[{text:'mensagem original'}]}]}])
    first.app.close()
    const resumed=await open(first.thread)
    try {
      expect(resumed.thread).toBe(first.thread)
      for (const options of fixture.options) {
        expect(options).toMatchObject({cwd,tools:[],settingSources:[],skills:[],strictMcpConfig:true,permissionMode:'dontAsk',
          allowedTools:['mcp__mirai__mirai_delegate','mcp__mirai__mirai_worktrees'],mcpServers:{mirai:{type:'sdk'}},systemPrompt:'Delegue a tarefa'})
      }
      expect(fixture.options.map(o=>[o.sessionId,o.resume])).toEqual([[first.thread,undefined],[undefined,first.thread]])
      expect(await fixture.list()).toMatchObject([{name:'mirai_delegate',inputSchema:{required:['title','instruction']}},{name:'mirai_worktrees'}])
      const result=fixture.call('mirai_delegate',{title:'Teste',instruction:'ler'})
      await expect.poll(()=>events.find(e=>e.kind==='tool')).toMatchObject({threadId:first.thread,tool:'mirai_delegate',args:{title:'Teste',instruction:'ler'}})
      resumed.app.toolResult(events.find(e=>e.kind==='tool')!.requestId!, 'adicional vinculada',true)
      expect(await result).toMatchObject({content:[{type:'text',text:'adicional vinculada'}]})
    } finally {resumed.app.close()}
  } finally {first.app.close()}
})

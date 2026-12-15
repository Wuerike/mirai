import assert from 'node:assert/strict'
import type {SessionConfig,SessionEvent,ToolResultObject} from '@github/copilot-sdk'
import type {CopilotTransport} from '../../src/providers/copilot'

export function copilotFixture(script?:(prompt:string,call:(args:Record<string,string>)=>Promise<string>)=>Promise<string>, communication?:(prompt:string,call:(name:string,args:Record<string,string>)=>Promise<string>,rejectNative:(name:string)=>Promise<boolean>,requestNative:()=>Promise<boolean>)=>Promise<string|undefined>){
  let config:SessionConfig={}, receive:(e:SessionEvent)=>void=()=>{}
  const sessionId='copilot-test'
  function emit(type:string,data:unknown){receive({type,data} as SessionEvent)}
  const session={sessionId,on(f:typeof receive){receive=f;return ()=>{}},async disconnect(){},async setModel(){},async getEvents(){return []},
    async abort(){emit('session.idle',{})},async send(message:unknown){
      if((message as {prompt:string}).prompt==='aguarde')return 'espera'
      const file=config.tools?.find(t=>t.name==='mirai_file')
      assert.ok(file?.handler)
      assert.deepEqual(config.availableTools,config.tools?.map(t=>'custom:'+t.name))
      const call=async(args:Record<string,string>)=>(await file.handler!(args,{sessionId,toolName:file.name,toolCallId:args.operation,arguments:args})) as ToolResultObject
      const scoped = await communication?.((message as {prompt:string}).prompt, async (name, args) => {
        const tool = config.tools?.find(entry => entry.name === name)
        assert.ok(tool?.handler, name)
        const result = await tool.handler(args,{sessionId,toolName:name,toolCallId:crypto.randomUUID(),arguments:args}) as ToolResultObject
        if (result.resultType !== 'success') throw Error(result.textResultForLlm)
        return result.textResultForLlm
      }, async name => {
        assert.ok(Array.isArray(config.availableTools))
        assert.ok(!config.availableTools.includes(name))
        const result = await config.onPermissionRequest!({kind:'mcp',toolName:name} as never,{sessionId} as never)
        return 'kind' in result && result.kind === 'reject'
      }, async () => {
        const result = await config.onPermissionRequest!({kind:'shell'} as never,{sessionId} as never)
        return 'kind' in result && result.kind === 'approve-once'
      })
      if(scoped){emit('assistant.message',{messageId:'resposta',content:scoped});emit('session.idle',{});return 'turno'}
      if(script){
        const text=await script((message as {prompt:string}).prompt,async args=>{const res=await call(args);assert.equal(res.resultType,'success');return res.textResultForLlm})
        emit('assistant.message',{messageId:'resposta',content:text});emit('session.idle',{});return 'turno'
      }
      const data='nome,valor\nMirai,1\n'
      const write=await call({operation:'write',path:'resultado.csv',content:data})
      assert.equal(write.resultType,'success')
      const read=await call({operation:'read',path:'resultado.csv'})
      assert.equal(JSON.parse(read.textResultForLlm).content,data)
      const decision=await config.onPermissionRequest!({kind:'shell'} as never,{sessionId} as never)
      assert.deepEqual(decision,{kind:'reject'})
      emit('assistant.message',{messageId:'resposta',content:'Mirai,1'})
      emit('session.idle',{})
      return 'prompt'
    }}
  const state:{loggedIn:boolean;resumed:string;cwd:string;client:CopilotTransport}={loggedIn:true,resumed:'',cwd:'',client:{
    async start(){},async forceStop(){},async getAuthStatus(){return {isAuthenticated:state.loggedIn}},
    async createSession(c:SessionConfig){config=c;state.cwd=String(c.workingDirectory);return session},
    async resumeSession(id:string,c:SessionConfig){state.resumed=id;return this.createSession(c)}
  } satisfies CopilotTransport}
  return state
}

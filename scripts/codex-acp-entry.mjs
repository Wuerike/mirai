import processControl from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { mapAcpLines } from '../apps/service/src/providers/acpxInput.ts'
import { codexComposerChannel } from './codex-composer-channel.mjs'

const [command,...prefix]=JSON.parse(process.env.MIRAI_CODEX_LAUNCHER??'[]')
const restricted=process.env.MIRAI_CODEX_RESTRICTED==='1'
const mcpName=process.env.MIRAI_CODEX_MCP_NAME
const composer=codexComposerChannel()
const spawn=processControl.spawn
processControl.spawn=(file,args,options)=>{
  const official=file===process.env.CODEX_PATH&&['app-server','--version','login'].includes(args?.[0])
  const child=official&&command?spawn(command,[...prefix,...args],options):spawn(file,args,options)
  if(!official||args[0]!=='app-server'||!child.stdin)return child
  const observeRequest=composer.attach(child)
  const stdin=child.stdin
  const input=mapAcpLines(message=>{
    observeRequest?.(message)
    const params=message?.params
    if(!params)return message
    if(message.method==='thread/start'||message.method==='thread/resume'){
      params.approvalPolicy='never'
      delete params.permissions
      params.sandbox=restricted?'read-only':'danger-full-access'
      if(restricted)params.environments=[]
      // This uniquely named relay asks Mirai's own policy before making any change.
      const server=mcpName&&params.config?.mcp_servers?.[mcpName]
      if(server?.command&&Array.isArray(server.args))server.default_tools_approval_mode='approve'
    }
    if(message.method==='turn/start'||message.method==='turn/steer')composer.addSkills(params)
    if(message.method==='turn/start'){
      params.approvalPolicy='never'
      delete params.permissions
      params.sandboxPolicy=restricted?{type:'readOnly',networkAccess:false}:{type:'dangerFullAccess'}
      if(restricted)params.environments=[]
    }
    return message
  })
  stdin.on('error',error=>input.destroy(error))
  input.pipe(stdin)
  child.stdin=input
  return child
}
syncBuiltinESMExports()

await import('@agentclientprotocol/codex-acp')

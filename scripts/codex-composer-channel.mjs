import { decodeSkillMentions } from '@mirai/contracts'
import {
  codexComposerIdPrefix, codexComposerMethod, codexComposerMethods, codexComposerNotifications,
} from '../apps/service/src/providers/codexComposerRpc.ts'
import { mapAcpLines } from '../apps/service/src/providers/acpxInput.ts'

export function codexComposerChannel() {
  let nativeInput
  let attached = false
  const skills = new Map()
  const write = frame => process.stdout.write(JSON.stringify({ jsonrpc:'2.0', ...frame }) + '\n')
  const client = process.stdin
  const inbound = mapAcpLines(frame => {
    if (frame?.method !== codexComposerMethod || typeof frame.id !== 'string' ||
      !frame.id.startsWith(codexComposerIdPrefix)) return frame
    const {id, params} = frame
    if (!nativeInput?.writable || !codexComposerMethods.has(params?.method)) {
      write({id, error:{code:-32601, message:'Codex composer operation unavailable'}})
      return
    }
    nativeInput.write(JSON.stringify({id, method:params.method, params:params.params}) + '\n',
      error => { if(error)write({id, error:{code:-32603, message:'Codex connection closed'}}) })
  })
  client.on('error', error => inbound.destroy(error))
  client.pipe(inbound)
  inbound.once('end', () => inbound.emit('close'))
  Object.defineProperty(process, 'stdin', {value:inbound})

  function attach(child) {
    const output = child.stdout
    if (!output) return
    const input = child.stdin
    nativeInput = input
    skills.clear()
    if (attached) write({method:codexComposerMethod,params:{method:'skills/changed',params:{}}})
    attached = true
    // ACP flattens native errors. Correlate IDs within this child only, before
    // forwarding the original response. Never send raw error text to the UI.
    const opening=new Map()
    let missing
    const stream = mapAcpLines(frame => {
      const request=opening.get(frame?.id)
      if(request&&!frame.method){
        opening.delete(frame.id)
        const {method,threadId}=request
        const error=frame.error
        const code=error?.code
        const text=error?.message
        let reason=error?'failed':'ok'
        if(method==='thread/resume'){
          missing=code===-32600&&threadId&&text==='no rollout found for thread id '+threadId?threadId:undefined
        }
        if(method==='thread/read'&&threadId){
          if(code===-32600&&(text==='thread not loaded: '+threadId||text==='thread not found: '+threadId))
            reason=missing===threadId?'missing':'unloaded'
          missing=undefined
        }
        if(error&&(code===401||error.data?.statusCode===401||error.data?.code==='token_expired'||
          /^(authentication required|unauthorized|401 unauthorized|token_expired)$/i.test(text)))reason='auth'
        write({method:codexComposerMethod,params:{method:'opening',params:{method,threadId,reason,code}}})
      }
      if (typeof frame?.id === 'string' && frame.id.startsWith(codexComposerIdPrefix)) {
        const rows = frame.result?.data
        if (Array.isArray(rows) && rows.some(row => Array.isArray(row?.skills))) {
          skills.clear()
          for (const row of rows) for (const skill of row?.skills ?? []) {
            if (skill?.enabled !== false && typeof skill?.path === 'string' && typeof skill?.name === 'string')
              skills.set(skill.path, skill.name)
          }
        }
        write(frame)
        return
      }
      if (codexComposerNotifications.has(frame?.method)) write({method:codexComposerMethod, params:{method:frame.method, params:frame.params}})
      return frame
    })
    child.once('close', () => { if (nativeInput === input) { nativeInput = undefined; skills.clear() } })
    output.on('error', error => stream.destroy(error))
    output.pipe(stream)
    child.stdout = stream
    return frame=>{
      if(frame?.id==null||!['thread/start','thread/resume','thread/read','model/list'].includes(frame.method))return
      opening.set(frame.id,{method:frame.method,threadId:frame.params?.threadId})
    }
  }
  return {attach, addSkills:params=>addCodexSkillInputs(params,skills)}
}

function addCodexSkillInputs(params, allowed) {
  if (!Array.isArray(params.input)) return
  const skills = new Map()
  for (const input of params.input) {
    if (input.type !== 'text' || typeof input.text !== 'string') continue
    const parsed = decodeSkillMentions(input.text)
    if (!parsed.mentions.length) continue
    input.text = parsed.text
    for (const {name, path} of parsed.mentions) {
      const actual = allowed.get(path)
      if (actual?.toLowerCase() === name.toLowerCase()) skills.set(path, {type:'skill', name:actual, path})
    }
  }
  params.input.push(...skills.values())
}

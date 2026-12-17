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
    const stream = mapAcpLines(frame => {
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

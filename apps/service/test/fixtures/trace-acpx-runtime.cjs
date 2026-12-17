const processes = require('node:child_process')
const { registerHooks, syncBuiltinESMExports } = require('node:module')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')

const runtime = pathToFileURL(resolve('dist/service/acpx-runtime.mjs')).href
const original = JSON.stringify(runtime + '?native-proof')
const capture = Symbol.for('mirai.native-proof.spawn')
const launch = {}
globalThis[capture] = launch
const spawn = processes.spawn
processes.spawn = function(command, args, options){
  launch.observe?.(options?.env ?? process.env)
  return spawn.call(this,command,args,options)
}
syncBuiltinESMExports()

const observer = `
  import { appendFileSync } from 'node:fs'
  import { randomUUID } from 'node:crypto'
  import { createAcpRuntime as create } from ${original}
  export * from ${original}

  export function createAcpRuntime(options) {
    const connection = randomUUID()
    const launch = globalThis[Symbol.for('mirai.native-proof.spawn')]
    let environment
    return create({...options, launchProcess(...args) {
      const previous = launch.observe
      launch.observe = env => { environment = env }
      try { return options.launchProcess(...args) }
      finally { launch.observe = previous }
    }, onAcpMessage(direction, frame) {
      options.onAcpMessage?.(direction, frame)
      if (direction !== 'outbound' || !['session/new','session/load','session/resume','session/prompt'].includes(frame.method)) return
      const { params, method } = frame
      const home = environment?.USERPROFILE ?? environment?.HOME
      const profile = environment?.CLAUDE_CONFIG_DIR ?? environment?.CODEX_HOME ?? environment?.COPILOT_HOME ?? environment?.XDG_CONFIG_HOME
      const texts = params.prompt?.filter(block => block.type === 'text').map(block => block.text)
      appendFileSync(process.env.MIRAI_NATIVE_ACPX_TRACE,
        JSON.stringify({connection,method,home,profile,cwd:params.cwd,sessionId:params.sessionId,texts})+'\\n')
    }})
  }
`
const observed = 'data:text/javascript;base64,' + Buffer.from(observer).toString('base64')
registerHooks({resolve(specifier,context,nextResolve){
  const result=nextResolve(specifier,context)
  return result.url===runtime?{...result,url:observed}:result
}})

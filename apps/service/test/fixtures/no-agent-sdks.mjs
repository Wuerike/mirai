import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier,context,next){
    if(/(?:^|\/)@(?:anthropic-ai\/claude-agent-sdk|github\/copilot-sdk)(?:$|[/-])/.test(specifier)){
      process.exitCode=1
      throw Error(`O teste encontrou um SDK de agente em execução: ${specifier}`)
    }
    return next(specifier,context)
  },
})

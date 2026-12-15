import { resolve } from 'node:path'
import type { AgentProgram } from '../../src/providers/program'

export function claudeProgram(behavior='normal') {
  return async (cwd:string):Promise<AgentProgram>=>({
    cwd,processCwd:cwd,binary:process.execPath,command:process.execPath,fromWindows:false,
    env:{...process.env},prefix:[resolve('apps/service/test/fixtures/claude-cli.mjs'),behavior],
  })
}

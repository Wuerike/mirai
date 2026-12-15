import { spawn,type ChildProcessWithoutNullStreams } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join,resolve } from 'node:path'
import type { Data } from '@mirai/contracts'

export function copilotFixture(root:string,behavior='service'){
  const trace=join(root,'copilot-rpc.jsonl')
  let child:ChildProcessWithoutNullStreams
  const fixture={
    loggedIn:true,
    get child(){return child},
    launch(cwd:string,tools:Data[]){
      child=spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'copilot','1.0.126',
        fixture.loggedIn?behavior:'auth',trace,JSON.stringify(tools.map(tool=>tool.name))],{cwd,stdio:'pipe'})
      return {cwd,child}
    },
    frames(){
      return readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line)) as {method?:string;params:Data}[]
    },
  }
  return fixture
}

import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readdir} from 'node:fs/promises'
import {join} from 'node:path'

export function forbiddenAgentPackage(name:string) {
  return /^@(?:anthropic-ai\/claude-(?:agent-sdk|code)|github\/copilot)(?:$|[-/])/i.test(name)
}

export async function verifyServiceRuntime(node:string,service:string,version:string,nodeVersion:string) {
  const modules=join(service,'node_modules')
  for(const scope of await readdir(modules)){
    if(!scope.startsWith('@'))continue
    for(const name of await readdir(join(modules,scope))){
      const id=scope+'/'+name
      assert.ok(!forbiddenAgentPackage(id),`Cliente ou SDK embutido: ${id}`)
    }
  }
  const run=(args:string[])=>execFileSync(node,args,{
    cwd:service,encoding:'utf8',timeout:30000,env:{...process.env,NODE_PATH:''},
  }).trim()
  const actualNode=run(['--version'])
  assert.equal(actualNode,'v'+nodeVersion)
  const actualService=run(['main.cjs','--version'])
  assert.equal(actualService,'mirai-service '+version)
  const pty=run(['-e',`
    const pty=require('@lydell/node-pty').spawn(process.execPath,['-e','console.log("PTY-OK")'],{cwd:process.cwd()})
    let data=''
    pty.onData(text=>data+=text)
    pty.onExit(event=>{
      if(event.exitCode || !data.includes('PTY-OK'))process.exit(1)
      process.stdout.write('PTY-OK',()=>process.exit(0))
    })
  `])
  assert.equal(pty,'PTY-OK')
  const duckdb=run(['--input-type=module','-e',`
    import {DuckDBInstance} from '@duckdb/node-api'
    const connection=await (await DuckDBInstance.create(':memory:')).connect()
    process.stdout.write(String((await connection.runAndReadAll('SELECT 40+2 AS n')).getRowsJS()[0][0]))
  `])
  assert.equal(duckdb,'42')
  return {node:actualNode,service:actualService,pty,duckdb}
}

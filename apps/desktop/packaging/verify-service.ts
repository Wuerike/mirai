import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readdir,readFile} from 'node:fs/promises'
import {basename,join,relative,sep} from 'node:path'

export function forbiddenAgentPackage(name:string) {
  return /^@(?:anthropic-ai\/claude-(?:agent-sdk|code)|github\/copilot)(?:$|[-/])/i.test(name)
}

export async function inspectPackContents(root:string) {
  const packages=new Set<string>(),forbidden=new Set<string>()
  for(const entry of await readdir(root,{recursive:true,withFileTypes:true})){
    const path=join(entry.parentPath,entry.name)
    const id=basename(entry.parentPath)+'/'+entry.name
    if(forbiddenAgentPackage(id))forbidden.add(id)
    if((entry.isFile()||entry.isSymbolicLink())&&/^(claude|copilot)(\.(exe|cmd|bat|ps1|sh))?$/i.test(entry.name))
      forbidden.add(relative(root,path).split(sep).join('/'))
    if(entry.isFile()&&entry.name==='package.json'){
      const {name}=JSON.parse(await readFile(path,'utf8'))
      if(typeof name==='string'){
        packages.add(name)
        if(forbiddenAgentPackage(name))forbidden.add(name)
      }
    }
  }
  return {packages:[...packages].sort(),forbidden:[...forbidden].sort()}
}

export async function verifyPackContents(root:string){
  const inventory=await inspectPackContents(root)
  assert.ok(!inventory.forbidden.length,`Cliente ou SDK embutido: ${inventory.forbidden.join(', ')}`)
  return inventory
}

export async function verifyServiceRuntime(node:string,service:string,version:string,nodeVersion:string) {
  await verifyPackContents(service)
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

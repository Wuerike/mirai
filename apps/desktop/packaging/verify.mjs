import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access,open,readdir,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { packageTarget } from './targets.ts'

async function binary(path,arch) {
  const file=await open(path)
  try {
    const header=Buffer.alloc(64)
    await file.read(header)
    assert.equal(header.subarray(0,4).toString('hex'),'7f454c46',path)
    assert.equal(header.readUInt16LE(18),arch==='arm64'?183:62,path)
  } finally {await file.close()}
}

export async function verifyPackage(product,arch,version,nodeVersion) {
  const resources=join(product,'resources')
  const executable=join(product,'Mirai')
  const service=join(resources,'service'),modules=join(service,'node_modules')
  await binary(executable,arch)
  for(const file of ['package.json','desktop/main.cjs','desktop/preload.cjs','ui/index.html']) await access(join(resources,'app',file))
  assert.equal(JSON.parse(await readFile(join(resources,'app','package.json'))).version,version)
  await access(join(service,'main.cjs'))
  const t=packageTarget(arch)
  const node=join(resources,'runtimes','linux-'+arch,'bin','node')
  const cli=join(modules,t.sdk,'claude')
  await binary(node,arch)
  await binary(cli,arch)
  const native=join(modules,t.pty,'prebuilds','linux-'+arch)
  const addons=(await readdir(native)).filter(name=>name.endsWith('.node'))
  assert.ok(addons.length,native)
  for(const addon of addons) await binary(join(native,addon),arch)
  for(const file of ['duckdb.node','libduckdb.so']) await binary(join(modules,t.duckdb,file),arch)
  if(arch===process.arch) {
    const run=(args)=>execFileSync(node,args,{cwd:service,encoding:'utf8',timeout:30000}).trim()
    assert.equal(run(['--version']),'v'+nodeVersion)
    assert.equal(run(['main.cjs','--version']),'mirai-service '+version)
    assert.match(execFileSync(cli,['--version'],{encoding:'utf8',timeout:30000}),/Claude Code/i)
    assert.equal(run(['--input-type=module','-e',`
      const {CopilotClient, RuntimeConnection} = await import('@github/copilot-sdk')
      const client = new CopilotClient({connection:RuntimeConnection.forStdio({})})
      try {
        await client.start()
        const status = await client.getAuthStatus()
        if (typeof status.isAuthenticated === 'boolean') process.stdout.write('COPILOT-OK')
      } finally { await client.forceStop() }
    `]),'COPILOT-OK')
    assert.equal(run(['-e',`(async()=>{
      const sdk=await import('@anthropic-ai/claude-agent-sdk')
      if(typeof sdk.query!=='function') process.exit(1)
      const pty=require('@lydell/node-pty').spawn(process.execPath,['-e','console.log("PTY-OK")'],{cwd:process.cwd()})
      let data='';pty.onData(s=>data+=s);pty.onExit(e=>{
        if(e.exitCode || !data.includes('PTY-OK'))process.exit(1)
        process.stdout.write('PTY-OK',()=>process.exit(0))
      })
    })()`]),'PTY-OK')
    assert.equal(run(['-e',`(async()=>{
      const {DuckDBInstance}=await import('@duckdb/node-api')
      const connection=await (await DuckDBInstance.create(':memory:')).connect()
      process.stdout.write(String((await connection.runAndReadAll('SELECT 40+2 AS n')).getRowsJS()[0][0]))
    })()`]),'42')
    console.log('Executados Node, serviço, CLI Claude --version, SDK Copilot, PTY e DuckDB',arch)
  }
}

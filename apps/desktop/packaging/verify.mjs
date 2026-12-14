import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access,lstat,open,readdir,readFile } from 'node:fs/promises'
import { createPublicKey } from 'node:crypto'
import { keyId } from '../src/updates/manifest.ts'
import { join } from 'node:path'
import { packageTarget } from './targets.ts'

async function binary(path,platform,arch) {
  const file=await open(path)
  try {
    const header=Buffer.alloc(64)
    await file.read(header)
    if(platform==='win32') {
      assert.equal(header.toString('ascii',0,2),'MZ',path)
      const coff=Buffer.alloc(6)
      await file.read(coff,0,6,header.readUInt32LE(60))
      assert.equal(coff.readUInt32LE(),0x4550,path)
      assert.equal(coff.readUInt16LE(4),arch==='arm64'?0xaa64:0x8664,path)
    } else if(platform==='linux') {
      assert.equal(header.subarray(0,4).toString('hex'),'7f454c46',path)
      assert.equal(header.readUInt16LE(18),arch==='arm64'?183:62,path)
    } else {
      const cpu=arch==='arm64'?0x0100000c:0x01000007
      if(header.readUInt32BE()===0xcffaedfe) assert.equal(header.readUInt32LE(4),cpu,path)
      else {
        const magic=header.readUInt32BE(),count=header.readUInt32BE(4)
        assert.ok([0xcafebabe,0xcafebabf].includes(magic) && count>0 && count<=32,path)
        const stride=magic===0xcafebabe?20:32,table=Buffer.alloc(count*stride)
        await file.read(table,0,table.length,8)
        assert.ok(Array.from({length:count},(_,i)=>table.readUInt32BE(i*stride)).includes(cpu),path)
      }
    }
  } finally {await file.close()}
}

export async function verifyUpdateBundle(desktop,platform,expected) {
  const config = JSON.parse(await readFile(join(desktop,'update.json'),'utf8'))
  assert.deepEqual(config,expected,'Configuração de atualização diferente da esperada')
  assert.equal(keyId(createPublicKey(config.publicKey)),config.keyId)
  const entries = ['helper.cjs']
  if (platform === 'linux') entries.push('linux-update.cjs')
  for (const file of entries) {
    const info = await lstat(join(desktop,file))
    assert.ok(info.isFile() && info.size > 0,file)
  }
}

export async function verifyPackage(product,platform,arch,version,nodeVersion,config) {
  const contents=platform==='darwin'?join(product,'Mirai.app','Contents'):product
  const resources=join(contents,platform==='darwin'?'Resources':'resources')
  const executable=platform==='darwin'?join(contents,'MacOS','Mirai'):join(product,platform==='win32'?'Mirai.exe':'Mirai')
  const service=join(resources,'service'),modules=join(service,'node_modules')
  await binary(executable,platform,arch)
  for(const file of ['package.json','desktop/main.cjs','desktop/preload.cjs','ui/index.html','ui/mirai.svg','ui/mirai.png']) await access(join(resources,'app',file))
  assert.equal(JSON.parse(await readFile(join(resources,'app','package.json'))).version,version)
  await verifyUpdateBundle(join(resources,'app','desktop'),platform,config)
  if (platform === 'darwin') {
    await binary(join(contents,'MacOS','MiraiUpdate'),platform,arch)
    await access(join(contents,'Library','LaunchDaemons','dev.mirai.desktop.update.plist'))
    execFileSync('/usr/bin/codesign',['--verify','--strict',join(product,'Mirai.app')])
  }
  await access(join(service,'main.cjs'))
  const t=packageTarget(platform,arch)
  const node=join(resources,'runtimes',t.id,'bin',t.binary)
  const cli=join(modules,t.sdk,platform==='win32'?'claude.exe':'claude')
  await binary(node,platform,arch)
  await binary(cli,platform,arch)
  const native=join(modules,t.pty,'prebuilds',t.id)
  const addons=(await readdir(native)).filter(name=>name.endsWith('.node'))
  assert.ok(addons.length,native)
  for(const addon of addons) await binary(join(native,addon),platform,arch)
  if(platform==='win32') for(const file of ['conpty.dll','OpenConsole.exe']) await binary(join(native,'conpty',file),platform,arch)
  if(platform==='darwin') await binary(join(native,'spawn-helper'),platform,arch)
  const library=platform==='darwin'?'libduckdb.dylib':platform==='win32'?'duckdb.dll':'libduckdb.so'
  for(const file of ['duckdb.node',library]) await binary(join(modules,t.duckdb,file),platform,arch)
  if(platform===process.platform && arch===process.arch) {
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

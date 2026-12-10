import assert from 'node:assert/strict'
import { execFileSync,spawn } from 'node:child_process'
import { access,mkdtemp,open,readdir,readFile,rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from '@playwright/test'
import { packageTargets } from './targets.ts'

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

async function verifyBridge(node,program) {
  const data=await mkdtemp(join(tmpdir(),'mirai-package-bridge-'))
  const child=spawn(node,[program,'--bridge','wsl:Mirai Package',data],{stdio:['pipe','pipe','inherit']})
  const lines=createInterface({input:child.stdout})
  let pid
  try {
    const target={environmentId:'wsl:Mirai Package'},operationId=crypto.randomUUID()
    const response=once(lines,'line',{signal:AbortSignal.timeout(20000)})
    child.stdin.write(JSON.stringify({version:1,operationId,target,action:'system.info',payload:{}})+'\n')
    const reply=JSON.parse((await response)[0])
    assert.equal(reply.operationId,operationId)
    assert.deepEqual(reply.target,target)
    pid=Number(reply.result.pid);assert.ok(pid>0)
    assert.equal(reply.result.environmentId,target.environmentId)
  } finally {lines.close();child.kill();if(pid) process.kill(pid);await rm(data,{recursive:true,force:true})}
}

export async function verifyPackage(product,platform,arch,version,nodeVersion) {
  const contents=platform==='darwin'?join(product,'Mirai.app','Contents'):product
  const resources=join(contents,platform==='darwin'?'Resources':'resources')
  const executable=platform==='darwin'?join(contents,'MacOS','Mirai'):join(product,platform==='win32'?'Mirai.exe':'Mirai')
  const service=join(resources,'service'),modules=join(service,'node_modules')
  await binary(executable,platform,arch)
  for(const file of ['package.json','desktop/main.cjs','desktop/preload.cjs','ui/index.html']) await access(join(resources,'app',file))
  assert.equal(JSON.parse(await readFile(join(resources,'app','package.json'))).version,version)
  await access(join(service,'main.cjs'))
  for(const t of packageTargets(platform,arch)) {
    const node=join(resources,'runtimes',t.platform+'-'+arch,'bin',t.binary)
    const cli=join(modules,t.sdk,t.platform==='win32'?'claude.exe':'claude')
    await binary(node,t.platform,arch)
    await binary(cli,t.platform,arch)
    const native=join(modules,t.pty,'prebuilds',t.platform+'-'+arch)
    const addons=(await readdir(native)).filter(name=>name.endsWith('.node'))
    assert.ok(addons.length,native)
    for(const addon of addons) await binary(join(native,addon),t.platform,arch)
    if(t.platform==='win32') for(const helper of ['conpty.dll','OpenConsole.exe']) await binary(join(native,'conpty',helper),t.platform,arch)
    if(t.platform==='darwin') await binary(join(native,'spawn-helper'),t.platform,arch)
    if(t.platform===process.platform && arch===process.arch) {
      const run=(args)=>execFileSync(node,args,{cwd:service,encoding:'utf8',timeout:30000}).trim()
      assert.equal(run(['--version']),'v'+nodeVersion)
      assert.equal(run(['main.cjs','--version']),'mirai-service '+version)
      assert.match(execFileSync(cli,['--version'],{encoding:'utf8',timeout:30000}),/Claude Code/i)
      assert.equal(run(['-e',`(async()=>{
        const sdk=await import('@anthropic-ai/claude-agent-sdk')
        if(typeof sdk.query!=='function') process.exit(1)
        const pty=require('@lydell/node-pty').spawn(process.execPath,['-e','console.log("PTY-OK")'],{cwd:process.cwd()})
        let data='';pty.onData(s=>data+=s);pty.onExit(e=>{
          if(e.exitCode || !data.includes('PTY-OK'))process.exit(1)
          // ConPTY can keep its worker alive after the child has exited.
          process.stdout.write('PTY-OK',()=>process.exit(0))
        })
      })()`]),'PTY-OK')
      if(platform==='win32' && t.platform==='linux') {
        await verifyBridge(node,join(service,'main.cjs'))
        console.log('Ponte Linux do pacote Windows conectada ao serviço por stdio.')
      }
      console.log('Executados Node, serviço, CLI Claude --version e PTY',t.platform,arch)
    }
  }
  if(platform!==process.platform || arch!==process.arch || (platform==='linux' && !(process.env.WAYLAND_DISPLAY || process.env.DISPLAY))) return
  const profile=await mkdtemp(join(tmpdir(),'mirai-package-window-'))
  let app,pid
  try {
    app=await _electron.launch({executablePath:executable,args:['--user-data-dir='+profile],timeout:30000})
    const page=await app.firstWindow({timeout:30000})
    await page.getByRole('heading',{name:'Nenhuma conversa',exact:true}).waitFor({timeout:30000})
    const info=await page.evaluate(environmentId=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'system.info',target:{environmentId},payload:{}}),'native:'+platform)
    assert.equal(info.environmentId,'native:'+platform);pid=Number(info.pid);assert.ok(pid>0)
    console.log('Janela do pacote conectada ao serviço',info.environmentId)
  } finally {
    if(pid) process.kill(pid)
    if(app) {
      let timedOut=false
      const timer=setTimeout(()=>{ timedOut=true;app.process().kill('SIGKILL') },30000)
      try { await app.close() } finally {clearTimeout(timer)}
      assert.ok(!timedOut,'A janela de teste não encerrou em 30 segundos')
    }
    await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150})
  }
}

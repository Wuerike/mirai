import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access,mkdtemp,open,readdir,readFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from '@playwright/test'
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
  if(arch===process.arch) {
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
        process.stdout.write('PTY-OK',()=>process.exit(0))
      })
    })()`]),'PTY-OK')
    console.log('Executados Node, serviço, CLI Claude --version e PTY',arch)
  }
  if(arch!==process.arch || !(process.env.WAYLAND_DISPLAY || process.env.DISPLAY)) return
  const profile=await mkdtemp(join(tmpdir(),'mirai-package-window-'))
  let app,pid
  try {
    app=await _electron.launch({executablePath:executable,args:['--user-data-dir='+profile],timeout:30000})
    const page=await app.firstWindow({timeout:30000})
    await page.getByRole('heading',{name:'Nenhuma conversa',exact:true}).waitFor({timeout:30000})
    const info=await page.evaluate(environmentId=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'system.info',target:{environmentId},payload:{}}),'local')
    assert.equal(info.environmentId,'local');pid=Number(info.pid);assert.ok(pid>0)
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

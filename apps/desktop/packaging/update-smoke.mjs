import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, createPublicKey, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir, userInfo } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { packageRecord } from './file-record.ts'
export { packageRecord } from './file-record.ts'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { readOffer, verifyManifest } from '../src/updates/manifest.ts'
import { installerFiles } from './targets.ts'

const hash = value => createHash('sha256').update(value).digest('hex')
const json = async file => JSON.parse(await readFile(file,'utf8'))
const {platform,arch} = process
const local = {environmentId:'local'}
const output = (file,args) => execFileSync(file,args,{encoding:'utf8',timeout:30000}).trim()

export function smokeOptions(args) {
  const string={type:'string'}
  const {values}=parseArgs({args,options:{from:string,to:string,revision:string,out:string,
    disposable:{type:'boolean'},deny:{type:'boolean'}}})
  assert.ok(values.disposable,'Use --disposable somente em uma máquina descartável')
  assert.match(values.revision,/^[a-f0-9]{40}$/)
  assert.ok(values.from && values.to && values.out)
  return values
}

// The server has exactly four GET routes. Requests cannot supply file paths.
export async function smokeSource(directory,installed,publicKey) {
  const manifest=await readFile(join(directory,'mirai-update.json'))
  const signature=await readFile(join(directory,'mirai-update.sig'))
  const signed=verifyManifest(manifest,signature,publicKey)
  assert.ok(signed,'Manifesto de ensaio inválido')
  const assets=signed.packages.map(({file,size})=>({name:file,size}))
  assets.push({name:'mirai-update.json',size:manifest.length},{name:'mirai-update.sig',size:signature.length})
  const release={tag_name:signed.tag,draft:false,prerelease:false,assets}
  const offer=readOffer({release,manifest:manifest.toString('base64'),signature:signature.toString('base64')},publicKey,installed)
  assert.ok(offer,'B precisa ser mais recente e compatível com A')
  const path=join(directory,offer.file)
  assert.deepEqual(await packageRecord(path),{file:offer.file,size:offer.size,sha256:offer.sha256})
  const base='/Wuerike/mirai/releases/download/'+signed.tag+'/'
  const metadata=new Map([
    ['/repos/Wuerike/mirai/releases/latest',Buffer.from(JSON.stringify(release))],
    [base+'mirai-update.json',manifest],
    [base+'mirai-update.sig',signature],
  ])
  let downloads=0
  const server=createServer((request,response)=>{
    const bytes=metadata.get(request.url)
    if (request.method!=='GET' || (!bytes && request.url!==base+offer.file)) return response.writeHead(404).end()
    response.setHeader('Content-Length',bytes?.length ?? offer.size)
    if (bytes) return response.end(bytes)
    downloads++
    void pipeline(createReadStream(path),response).catch(()=>response.destroy())
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {offer,origin:'http://127.0.0.1:'+server.address().port,manifestHash:hash(manifest),downloads:()=>downloads,
    close:()=>{server.close();server.closeAllConnections()}}
}

export function assertReturn(before,after,expected) {
  for (const phase of [before,after]) {
    assert.equal(phase.instances,1)
    for (const pid of [phase.pid,phase.servicePid]) assert.ok(Number.isSafeInteger(pid) && pid>1)
    assert.notEqual(phase.pid,phase.servicePid)
    assert.equal(phase.apiRevision,SERVICE_API_REVISION)
    assert.match(phase.serviceBuild,/^[a-f0-9]{16}$/)
    assert.match(phase.profile,/^[a-f0-9]{64}$/)
    assert.ok(phase.account)
    for (const name of ['activity','conversation','tabs','draft']) assert.match(phase.data[name],/^[a-f0-9]{64}$/)
  }
  assert.notEqual(before.pid,after.pid)
  assert.notEqual(before.servicePid,after.servicePid)
  assert.equal(after.version,expected)
  assert.equal(after.profile,before.profile)
  assert.equal(after.account,before.account)
  assert.deepEqual(after.data,before.data)
}

async function port() {
  const server=createServer().listen(0,'127.0.0.1')
  await once(server,'listening')
  const number=server.address().port
  server.close()
  return number
}

async function until(label,read,signal) {
  for (;;) {
    if (signal.aborted) throw Error('Tempo esgotado em '+label)
    const value=await read()
    if (value) return value
    await delay(300)
  }
}

async function connect(port,ui,signal) {
  const page=await until('abertura do Electron',async()=>{
    const pages=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(5000)})
      .then(r=>r.json()).catch(()=>[])
    const windows=pages.filter(p=>p.type==='page' && p.url===pathToFileURL(ui).href)
    assert.ok(windows.length<=1,'Mais de uma janela do aplicativo')
    return windows[0]
  },signal)
  const socket=new WebSocket(page.webSocketDebuggerUrl)
  await once(socket,'open',{signal})
  let next=0
  async function evaluate(expression) {
    const id=++next
    const reply=new Promise((resolve,reject)=>{
      function read(event) {
        const response=JSON.parse(event.data)
        if (response.id!==id) return
        cleanup()
        if (response.error || response.result.exceptionDetails) {
          reject(Error(JSON.stringify(response.error ?? response.result.exceptionDetails)))
        } else resolve(response.result.result.value)
      }
      function stop() { cleanup();reject(Error('Conexão CDP encerrada')) }
      function cleanup() {
        signal.removeEventListener('abort',stop)
        socket.removeEventListener('message',read)
        socket.removeEventListener('close',stop)
      }
      signal.addEventListener('abort',stop)
      socket.addEventListener('message',read)
      socket.addEventListener('close',stop)
    })
    socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true,userGesture:true}}))
    return reply
  }
  const wait=expression=>until(expression,()=>evaluate(expression),signal)
  async function click(selector) {
    const element='document.querySelector('+JSON.stringify(selector)+')'
    await wait('!!'+element)
    await evaluate(element+'.click()')
  }
  const request=(action,target=local,payload={})=>evaluate('window.mirai.command('+JSON.stringify(command(action,target,payload))+')')
  await wait('!!window.mirai?.updates && !!document.querySelector("[data-nav-add]:enabled")')
  return {request,wait,click,evaluate,close:()=>socket.close()}
}

// Seed a prior conversation locally. A smoke test must never contact an agent or use a login.
async function seed(page,profile) {
  const marker=randomUUID()
  const {target,path}=await page.request('workspace.create',local,{title:'Mirai '+marker,selection:[],accessMode:'ask-for-approval',provider:'codex'})
  const strip=await page.request('tabs.read',target)
  const file='draft.txt'
  await writeFile(join(path,file),'original',{flag:'wx'})
  const draft=await page.request('draft.read',target,{path:file})
  await page.request('draft.put',target,{path:file,base:draft.base,revision:draft.revision,content:marker})
  // Let the service derive the single-pane layout including the newly added draft.
  await page.request('tabs.save',target,{revision:strip.revision,selected:strip.selected,tabs:[...strip.tabs,{kind:'file',path:file,target}]})
  const db=new DatabaseSync(join(profile,'service','mirai.sqlite'),{timeout:5000})
  try {
    db.prepare('INSERT INTO events(operation_id,target,kind,payload) VALUES (?,?,?,?)')
      .run(randomUUID(),JSON.stringify(strip.tabs[0].target),'chat.message',JSON.stringify({role:'user',text:marker,at:Date.now()}))
  } finally { db.close() }
  await page.request('navigation.select',target)
  await page.evaluate('localStorage.setItem("smoke-profile",'+JSON.stringify(marker)+')')
  return {target,path,file,marker}
}

async function readData(page,profile,{target,path,file,marker}) {
  const db=new DatabaseSync(join(profile,'service','mirai.sqlite'),{readOnly:true,timeout:5000})
  let activity
  try {
    activity=db.prepare('SELECT id,title,path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId)
    assert.deepEqual({...activity},{id:target.workspaceId,title:'Mirai '+marker,path})
  } finally { db.close() }
  const {events}=await page.request('events.read')
  const conversation=events.find(event=>event.kind==='chat.message' && event.target.workspaceId===target.workspaceId)
  assert.equal(conversation.payload.text,marker)
  const tabs=await page.request('tabs.read',target)
  assert.equal(tabs.tabs.length,2)
  assert.equal(tabs.tabs[0].target.conversationId,conversation.target.conversationId)
  assert.equal(tabs.tabs[1].path,file)
  const draft=await page.request('draft.read',target,{path:file})
  assert.equal(draft.content,marker)
  assert.equal(draft.dirty,true)
  assert.equal(await readFile(join(path,file),'utf8'),'original')
  assert.equal(await page.evaluate('localStorage.getItem("smoke-profile")'),marker)
  return Object.fromEntries(Object.entries({activity,conversation,tabs,draft}).map(([k,v])=>[k,hash(JSON.stringify(v))]))
}

function ownerAndDesktop(profile,servicePid) {
  assert.ok(Number.isSafeInteger(servicePid) && servicePid>1)
  const match='--user-data-dir='+profile
  if (platform==='win32') {
    const script=`
      $ErrorActionPreference='Stop'
      $rows = @(Get-CimInstance Win32_Process -Filter "Name='Mirai.exe' OR ProcessId=${servicePid}" | ForEach-Object {
        $owner = Invoke-CimMethod -InputObject $_ -MethodName GetOwner
        [pscustomobject]@{pid=$_.ProcessId;owner=$owner.User;line=$_.CommandLine}
      })
      ConvertTo-Json -InputObject $rows -Compress`
    const rows=JSON.parse(output('powershell.exe',['-NoProfile','-NonInteractive','-Command',script]))
    const desktops=rows.filter(row=>row.line?.includes(match) && !row.line.includes('--type='))
    assert.equal(desktops.length,1)
    for (const row of [desktops[0],rows.find(row=>row.pid===servicePid)]) {
      assert.equal(row.owner.toLowerCase(),userInfo().username.toLowerCase())
    }
    return desktops[0]
  }
  const lines=output('/bin/ps',['-ww','-ax','-o','pid=,uid=,command=']).split('\n')
  const rows=lines.map(line=>/^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line)).filter(Boolean)
  const desktops=rows.filter(row=>row[3].includes(match) && !row[3].includes('--type='))
  assert.equal(desktops.length,1)
  for (const row of [desktops[0],rows.find(row=>Number(row[1])===servicePid)]) assert.equal(Number(row[2]),process.getuid())
  return {pid:Number(desktops[0][1]),line:desktops[0][3]}
}

async function observe(page,resources,profile,prior,reopened) {
  const info=await page.request('system.info')
  const desktop=ownerAndDesktop(profile,info.pid)
  assert.equal(desktop.line.includes('--mirai-update='),reopened)
  const config=await json(join(resources,'app','desktop','update.json'))
  const state=await page.evaluate('window.mirai.updates.snapshot()')
  assert.equal(state.installed,config.version)
  assert.equal(info.environmentId,'local')
  assert.equal(info.build,hash(await readFile(join(resources,'service','main.cjs'))).slice(0,16))
  if (platform==='linux') {
    assert.equal(output('/usr/bin/dpkg-query',['-W','-f=${Version}','mirai']),state.installed)
    assert.equal((await lstat(prior.path)).uid,process.getuid())
  }
  return {
    version:state.installed,mode:config.mode,keyId:config.keyId,
    account:hash(userInfo().username),profile:hash(profile),instances:1,pid:desktop.pid,
    servicePid:info.pid,serviceBuild:info.build,apiRevision:info.apiRevision,data:await readData(page,profile,prior),
  }
}

function stop(pid) {
  if (pid>1) try { process.kill(pid) } catch (error) {
    if (error.code!=='ESRCH') console.warn('Falha ao encerrar o processo de ensaio',pid,error.code)
  }
}

// Executed in the disposable renderer. Never sample the values of any controls.
export function watchAuthorization() {
  const key='smoke-authorization'
  const panel='.update-panel,.update-settings,dialog,[role=dialog]'
  const field='input,textarea,[contenteditable=true],[role=textbox]'
  const secret='input[type=password],[autocomplete=current-password],[autocomplete=new-password]'
  const reject=()=>localStorage.setItem(key,'unexpected')
  function inspect(node,parent) {
    if (!(node instanceof Element)) return
    if (node.matches(secret) || node.querySelector(secret) ||
        (node.closest(panel) || parent?.closest(panel)) && (node.matches(field) || node.querySelector(field)) ||
        node.querySelector(':is('+panel+') :is('+field+')')) reject()
  }
  localStorage.setItem(key,'watching')
  inspect(document.body)
  window.prompt=()=>{reject();return null}
  new MutationObserver(records=>{
    for (const {type,target,addedNodes} of records) {
      if (type==='attributes') inspect(target)
      for (const node of addedNodes) inspect(node,target)
    }
  }).observe(document.body,{subtree:true,childList:true,attributes:true,
    attributeFilter:['type','role','autocomplete','contenteditable']})
}

async function transition({from,to,revision,out,deny=false}) {
  assert.notEqual(process.getuid?.(),0,'Execute como o usuário do desktop')
  assert.ok(!deny || platform!=='win32')
  const executable=platform==='darwin' ? '/Applications/Mirai.app/Contents/MacOS/Mirai' :
    platform==='win32' ? join(process.env.LOCALAPPDATA,'Programs','Mirai','Mirai.exe') : '/opt/mirai/Mirai'
  const resources=platform==='darwin' ? resolve(dirname(executable),'../Resources') : join(dirname(executable),'resources')
  const ui=join(resources,'app','ui','index.html')
  const config=await json(join(resources,'app','desktop','update.json'))
  assert.equal(config.mode,'test','A precisa ser um pacote de ensaio')
  const installed={platform,arch,version:config.version}
  const first=await packageRecord(from)
  assert.equal(first.file,installerFiles(config.version).find(item=>item.platform===platform && item.arch===arch).file)
  const source=await smokeSource(to,installed,createPublicKey(config.publicKey))
  const profile=await mkdtemp(join(tmpdir(),'mirai-transition-'))
  const signal=AbortSignal.timeout(20*60*1000)
  let app,page,servicePid,desktopPid
  try {
    const startPort=await port()
    let nextPort=await port()
    while (nextPort===startPort) nextPort=await port()
    const env={...process.env,MIRAI_WORKSPACE_ROOT:join(profile,'activities'),MIRAI_CODEX_PATH:join(profile,'absent-codex'),
      MIRAI_UPDATE_TEST_ORIGIN:source.origin,MIRAI_UPDATE_TEST_PORT:String(nextPort)}
    app=spawn(executable,['--user-data-dir='+profile,'--remote-debugging-port='+startPort],{env,stdio:'inherit'})
    const exit=once(app,'exit')
    console.log('Abrindo A',config.version)
    page=await connect(startPort,ui,signal)
    // The disposable profile may open the guide with agent radio buttons.
    // Finish onboarding before watching for credential fields during the update.
    if (await page.evaluate('!!document.querySelector("dialog.first-use-guide")')) {
      await page.click('dialog.first-use-guide[open] [data-guide-skip]:enabled')
      await page.wait('!document.querySelector("dialog.first-use-guide")')
      assert.equal(await page.evaluate('window.mirai.firstUse().then(state=>state.status)'),'skipped')
    }
    servicePid=(await page.request('system.info')).pid
    const prior=await seed(page,profile)
    const before=await observe(page,resources,profile,prior,false)
    assert.equal(before.pid,app.pid)
    await page.evaluate('('+watchAuthorization.toString()+')()')
    await page.click('.update-notice')
    assert.equal(source.downloads(),0)
    console.log('Baixando',source.offer.file)
    await page.click('.update-panel [data-update-action=download]:enabled')
    await page.wait('!!document.querySelector(".update-panel [data-update-action=install]:enabled")')
    assert.equal(source.downloads(),1)
    console.log(deny ? 'Recuse a autorização no sistema' : 'Instalando o pacote verificado')
    await page.click('.update-panel [data-update-action=install]:enabled')
    const failure=page.evaluate(`new Promise(resolve=>window.mirai.updates.subscribe(state=>{
      if (state.prepareError || state.failure) resolve(state.prepareError || state.failure)
    }))`).catch(()=>undefined)
    const resultA=await Promise.race([failure,exit,once(signal,'abort').then(()=>{throw Error('A não encerrou')})])
    if (typeof resultA==='string') throw Error('Falha na preparação de A: '+resultA)
    page.close()
    await exit
    servicePid=undefined
    page=await connect(nextPort,ui,signal)
    servicePid=(await page.request('system.info')).pid
    desktopPid=ownerAndDesktop(profile,servicePid).pid
    const result=deny ? 'denied' : 'success'
    const attempt=await page.wait('window.mirai.updates.snapshot().then(s=>s.attempt)')
    assert.deepEqual(attempt,{version:source.offer.version,result})
    const folder=await page.request('workspace.checkFolder',prior.target)
    assert.equal(folder.status,'available','Activity folder after restart: '+folder.status)
    assert.equal(await page.evaluate('localStorage.getItem("smoke-authorization")'),'watching',
      'A atualização não pode pedir dados de autenticação no Mirai')
    await page.wait('!!document.querySelector(".user-bubble") && document.querySelectorAll(".workspace-tab").length===2')
    assert.equal(await page.evaluate('document.querySelector(".user-bubble").innerText.trim()'),prior.marker)
    const after=await observe(page,resources,profile,prior,true)
    assertReturn(before,after,deny ? before.version : source.offer.version)
    if (!deny) {
      await page.click('.rail-settings')
      await page.click('[data-settings-page=updates]')
      await page.wait('!!document.querySelector(".update-success")')
      assert.equal(await page.evaluate('!!document.querySelector(".update-notice")'),false)
    }
    const history=await json(join(profile,'updates','history.json'))
    const {file,size,sha256}=source.offer
    const evidence={schema:1,revision,platform,arch,first,second:{file,size,sha256},before,after,
      history,result,manifestHash:source.manifestHash,downloads:source.downloads()}
    if (platform!=='win32') {
      const authorization=await json(join(profile,'updates','smoke-authorization.json'))
      assert.deepEqual(authorization,{mechanism:platform==='linux'?'pkexec':'SMAppService',result})
      evidence.authorization=authorization
    }
    await mkdir(out,{recursive:true})
    const path=join(out,platform+'-'+arch+'-'+result+'.json')
    await writeFile(path,JSON.stringify(evidence,null,2)+'\n',{flag:'wx'})
    console.log('Transição conferida',path)
  } finally {
    source.close()
    page?.close()
    if (app?.pid && app.exitCode===null && app.signalCode===null) app.kill()
    stop(desktopPid)
    stop(servicePid)
    await rm(profile,{recursive:true,force:true,maxRetries:20,retryDelay:200})
  }
}

if (import.meta.main) await transition(smokeOptions(process.argv.slice(2)))

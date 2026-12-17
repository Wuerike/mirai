import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cp,mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import test,{type TestContext} from 'node:test'
import {isRecord} from '@mirai/contracts'

const manifest=JSON.parse(readFileSync('apps/service/package.json','utf8'))
const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
const sdks=['@anthropic-ai/claude-agent-sdk','@github/copilot-sdk']
const exclusive=['koffi','@koromix/koffi-','lossless-json','vscode-jsonrpc']

test('PACK Dependências de produção excluem SDKs e conservam módulos compartilhados',()=>{
  assert.deepEqual(lock.packages['apps/service'].dependencies,manifest.dependencies)
  for(const name of ['@duckdb/node-api','@lydell/node-pty','zod'])
    assert.ok(manifest.dependencies[name]&&lock.packages['node_modules/'+name],name)
  const packages=Object.entries(lock.packages).filter(([,entry])=>!isRecord(entry)||entry.dev!==true)
    .map(([path])=>path.split('node_modules/').at(-1))
  for(const name of [...sdks,...exclusive])
    assert.ok(!packages.some(id=>id===name||id?.startsWith(name.endsWith('-')?name:name+'-')),name)
})

test('PACK Serviço importa sem os módulos dos SDKs instalados',async t=>{
  const {service}=await isolatedService(t)
  execFileSync(process.execPath,['-e',`
    const assert=require('node:assert/strict')
    const lookup=require('node:module').createRequire(${JSON.stringify(join(service,'main.cjs'))})
    for(const name of ${JSON.stringify(sdks)})assert.throws(()=>lookup.resolve(name),{code:'MODULE_NOT_FOUND'})
  `])
  assert.equal(execFileSync(process.execPath,['--import','./apps/service/test/fixtures/no-agent-sdks.mjs',
    join(service,'main.cjs'),'--version'],{encoding:'utf8'}).trim(),'mirai-service '+manifest.version)
})

async function isolatedService(t:TestContext) {
  const service=await mkdtemp(join(tmpdir(),'mirai-package-service-'))
  t.after(()=>rm(service,{recursive:true,force:true,maxRetries:5,retryDelay:100}))
  await cp('dist/service/main.cjs',join(service,'main.cjs'))
  await cp('dist/service/acpx-runtime.mjs',join(service,'acpx-runtime.mjs'))
  await cp('dist/service/codex-acp.mjs',join(service,'codex-acp.mjs'))
  await cp('dist/service/claude-acp.mjs',join(service,'claude-acp.mjs'))
  const modules=join(service,'node_modules')
  await mkdir(modules)
  for(const namespace of ['@lydell','@duckdb'])
    await symlink(resolve('node_modules',namespace),join(modules,namespace),'junction')
  return {service,modules}
}

test('ACPX-PACK inicia um turno pelo módulo ESM do serviço isolado',async t=>{
  const {service}=await isolatedService(t)
  const main=readFileSync(join(service,'main.cjs'),'utf8')
  for(const asset of ['acpx-runtime.mjs','claude-acp.mjs','codex-acp.mjs']){
    const buildDigest=createHash('sha256').update(readFileSync(join(service,asset))).digest('hex')
    assert.ok(main.includes(buildDigest),asset)
  }
  const result=execFileSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import { createAcpRuntime, createAgentRegistry, createFileSessionStore } from './acpx-runtime.mjs'
    const cwd=process.cwd()
    const runtime=createAcpRuntime({
      cwd, permissionMode:'deny-all', fs:false, terminal:false,
      sessionStore:createFileSessionStore({stateDir:cwd+'/state'}),
      agentRegistry:createAgentRegistry({overrides:{fixture:[process.execPath,process.argv[1]]}}),
    })
    try {
      const handle=await runtime.ensureSession({sessionKey:'pack',agent:'fixture',mode:'persistent'})
      const turn=runtime.startTurn({handle,text:'mensagem do pacote',mode:'prompt',requestId:'pack-turn'})
      let text=''
      for await (const event of turn.events) if(event.type==='text_delta')text+=event.text
      assert.equal((await turn.result).status,'completed')
      assert.equal((await runtime.getStatus({handle})).backendSessionId,'native-fixture-session')
      console.log(text)
    } finally {
      await runtime.shutdown()
    }
  `,resolve('apps/service/test/fixtures/acpx-agent.mjs')],{
    cwd:service,encoding:'utf8',timeout:30000,env:{...process.env,NODE_PATH:''},
  })
  assert.equal(result.trim(),'fixture: mensagem do pacote')
})

test('PACK Verificador executa o serviço, um PTY e uma consulta DuckDB isolados',async t=>{
  const {verifyServiceRuntime}=await import('../../desktop/packaging/verify-service.ts')
  const {service}=await isolatedService(t)
  assert.deepEqual(await verifyServiceRuntime(process.execPath,service,manifest.version,process.versions.node),{
    node:process.version,service:'mirai-service '+manifest.version,pty:'PTY-OK',duckdb:'42',
  })
})

test('PACK Verificador recusa a configuração com um SDK embutido',async t=>{
  const {verifyServiceRuntime}=await import('../../desktop/packaging/verify-service.ts')
  const {service,modules}=await isolatedService(t)
  for(const name of ['@anthropic-ai/claude-agent-sdk-linux-x64','@github/copilot-sdk']){
    const sdk=join(modules,name)
    await mkdir(sdk,{recursive:true})
    await assert.rejects(verifyServiceRuntime(process.execPath,service,manifest.version,process.versions.node),
      {message:`Cliente ou SDK embutido: ${name}`})
    await rm(sdk,{recursive:true})
  }
})

test('PACK Quatro composições mantêm apenas componentes de serviço necessários',async()=>{
  const {installerFiles,packageTarget,servicePackages}=await import('../../desktop/packaging/targets.ts')
  for(const {platform,arch} of installerFiles(manifest.version)){
    const target=packageTarget(platform,arch)
    assert.deepEqual([...servicePackages(target)].sort(),[
      '@duckdb/node-api','@duckdb/node-bindings',`@duckdb/node-bindings-${platform}-${arch}`,
      '@lydell/node-pty',`@lydell/node-pty-${platform}-${arch}`,'zod',
    ].sort())
    assert.ok(target.runtimePackage.startsWith('node-'))
  }
})

test('PACK Árvore do instalador rejeita executáveis e SDKs aninhados sob outros nomes',async t=>{
  const {verifyPackContents}=await import('../../desktop/packaging/verify-service.ts')
  const {service,modules}=await isolatedService(t)
  const shared=join(modules,'zod')
  await mkdir(shared)
  await writeFile(join(shared,'package.json'),JSON.stringify({name:'zod'}))
  assert.deepEqual(await verifyPackContents(service),{packages:['zod'],forbidden:[]})
  const alias=join(modules,'zod','node_modules','transporte')
  await mkdir(alias,{recursive:true})
  await writeFile(join(alias,'package.json'),JSON.stringify({name:'@github/copilot-sdk'}))
  await assert.rejects(verifyPackContents(service),{message:'Cliente ou SDK embutido: @github/copilot-sdk'})
  await rm(alias,{recursive:true})
  await mkdir(join(service,'bin'))
  await writeFile(join(service,'bin','claude.exe'),'executável de ensaio')
  await assert.rejects(verifyPackContents(service),{message:'Cliente ou SDK embutido: bin/claude.exe'})
})

const candidateRevision='9'.repeat(40), digest='a'.repeat(64)

async function measurements() {
  const {baselineRevision,baselineVersion}=await import('../../desktop/packaging/pack-evidence.ts')
  const {installerFiles}=await import('../../desktop/packaging/targets.ts')
  return installerFiles(manifest.version).map((target,index)=>{
    const reference=installerFiles(baselineVersion)[index]
    const product={version:manifest.version,desktop:digest,service:digest,runtime:digest,packages:['zod'],forbidden:[]}
    const conditions={machine:digest,system:'sistema de teste',node:'v24.21.0',electron:'45.7.0',
      tool:digest,compression:'ensaio',signing:digest}
    const before={schema:1 as const,...reference,version:baselineVersion,revision:baselineRevision,conditions,
      installer:{file:reference.file,size:200,sha256:'b'.repeat(64)},product:{...product,version:baselineVersion}}
    const after={...before,...target,version:manifest.version,revision:candidateRevision,
      installer:{file:target.file,size:100,sha256:digest},product}
    return {target,before,after}
  })
}

test('PACK Medições rejeitam destino ausente ou duplicado',async()=>{
  const {verifyPackMatrix}=await import('../../desktop/packaging/pack-evidence.ts')
  const rows=await measurements()
  assert.doesNotThrow(()=>verifyPackMatrix(rows,manifest.version,candidateRevision))
  assert.throws(()=>verifyPackMatrix(rows.slice(1),manifest.version,candidateRevision),/destinos/)
  assert.throws(()=>verifyPackMatrix([...rows.slice(0,-1),rows[0]],manifest.version,candidateRevision),/destinos/)
})

test('PACK Medição recusa revisão, bytes e SHA divergentes do artefato',async()=>{
  const {verifyMeasurement}=await import('../../desktop/packaging/pack-evidence.ts')
  const [{target,after}]=await measurements()
  const verify=(record:typeof after)=>verifyMeasurement(record,target,manifest.version,candidateRevision,after.installer)
  assert.doesNotThrow(()=>verify(after))
  assert.throws(()=>verify({...after,revision:'8'.repeat(40)}),/revisão/)
  assert.throws(()=>verify({...after,installer:{...after.installer,size:99}}),/bytes ou SHA/)
  assert.throws(()=>verify({...after,installer:{...after.installer,sha256:'f'.repeat(64)}}),/bytes ou SHA/)
})

test('PACK SHA detecta adulteração do instalador com o mesmo tamanho',async t=>{
  const {readInstaller,verifyMeasurement}=await import('../../desktop/packaging/pack-evidence.ts')
  const [{target,after}]=await measurements()
  const dir=await mkdtemp(join(tmpdir(),'mirai-artifact-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,target.file)
  await writeFile(path,'MZ artefato A')
  const installer=await readInstaller(path)
  const record={...after,installer}
  verifyMeasurement(record,target,manifest.version,candidateRevision,installer)
  await writeFile(path,'MZ artefato B')
  const altered=await readInstaller(path)
  assert.equal(altered.size,installer.size)
  assert.throws(()=>verifyMeasurement(record,target,manifest.version,candidateRevision,altered),/bytes ou SHA/)
})

test('PACK Comparação exige redução sob as mesmas condições',async()=>{
  const {verifyPackMatrix}=await import('../../desktop/packaging/pack-evidence.ts')
  const [row,...rest]=await measurements()
  assert.throws(()=>verifyPackMatrix([{...row,after:{...row.after,installer:{...row.after.installer,size:200}}},...rest],
    manifest.version,candidateRevision),/menor/)
  assert.throws(()=>verifyPackMatrix([{...row,after:{...row.after,conditions:{...row.after.conditions,tool:'e'.repeat(64)}}},...rest],
    manifest.version,candidateRevision),/condições/)
  assert.throws(()=>verifyPackMatrix([{...row,after:{...row.after,conditions:{...row.after.conditions,node:''}}},...rest],
    manifest.version,candidateRevision),/condições/)
})

test('PACK Retomada recusa outro ID nativo ou outro instalador',async()=>{
  const {verifyAgentEvidence}=await import('../../desktop/packaging/pack-evidence.ts')
  const rows=await measurements()
  const candidates=rows.map(row=>row.after)
  const record={schema:1 as const,provider:'codex',clientVersion:'1.2.3',revision:candidateRevision,
    platform:candidates[0].platform,arch:candidates[0].arch,installer:candidates[0].installer,
    service:digest,first:{thread:digest,turn:'b'.repeat(64),answer:'c'.repeat(64),pid:10},
    resumed:{thread:digest,turn:'d'.repeat(64),answer:'e'.repeat(64),pid:20},recalled:true}
  assert.doesNotThrow(()=>verifyAgentEvidence(record,'codex',candidates,candidateRevision))
  assert.throws(()=>verifyAgentEvidence({...record,resumed:{...record.resumed,thread:'b'.repeat(64)}},'codex',candidates,candidateRevision),/ID nativo/)
  assert.throws(()=>verifyAgentEvidence({...record,installer:{...record.installer,sha256:'f'.repeat(64)}},'codex',candidates,candidateRevision),/instalador/)
})

test('PACK Código-fonte empacotado aceita revisão completa sem Git',async t=>{
  const {sourceRevision}=await import('../../desktop/packaging/pack-evidence.ts')
  const dir=await mkdtemp(join(tmpdir(),'mirai-source-tarball-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  assert.equal(sourceRevision(dir,{}),null)
  assert.equal(sourceRevision(dir,{MIRAI_PACK_REVISION:candidateRevision}),candidateRevision)
  assert.throws(()=>sourceRevision(dir,{MIRAI_PACK_REVISION:'9abc'}),/revisão/)
})

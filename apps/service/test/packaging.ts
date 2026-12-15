import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {cp,mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import test,{type TestContext} from 'node:test'

const manifest=JSON.parse(readFileSync('apps/service/package.json','utf8'))
const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
const sdks=['@anthropic-ai/claude-agent-sdk','@github/copilot-sdk']
const exclusive=['koffi','@koromix/koffi-','lossless-json','vscode-jsonrpc']

test('PACK Dependências de produção excluem SDKs e conservam módulos compartilhados',()=>{
  assert.deepEqual(lock.packages['apps/service'].dependencies,manifest.dependencies)
  for(const name of ['@duckdb/node-api','@lydell/node-pty','zod'])
    assert.ok(manifest.dependencies[name]&&lock.packages['node_modules/'+name],name)
  const packages=Object.keys(lock.packages).map(path=>path.split('node_modules/').at(-1))
  for(const name of [...sdks,...exclusive])
    assert.ok(!packages.some(id=>id===name||id?.startsWith(name.endsWith('-')?name:name+'-')),name)
})

test('PACK Serviço importa sem os módulos dos SDKs instalados',()=>{
  execFileSync(process.execPath,['-e',`
    const assert=require('node:assert/strict')
    const lookup=require('node:module').createRequire(${JSON.stringify(resolve('apps/service/package.json'))})
    for(const name of ${JSON.stringify(sdks)})assert.throws(()=>lookup.resolve(name),{code:'MODULE_NOT_FOUND'})
  `])
  assert.equal(execFileSync(process.execPath,['--import','./apps/service/test/fixtures/no-agent-sdks.mjs',
    'dist/service/main.cjs','--version'],{encoding:'utf8'}).trim(),'mirai-service '+manifest.version)
})

async function isolatedService(t:TestContext) {
  const service=await mkdtemp(join(tmpdir(),'mirai-package-service-'))
  t.after(()=>rm(service,{recursive:true,force:true,maxRetries:5,retryDelay:100}))
  await cp('dist/service/main.cjs',join(service,'main.cjs'))
  const modules=join(service,'node_modules')
  await mkdir(modules)
  for(const namespace of ['@lydell','@duckdb'])
    await symlink(resolve('node_modules',namespace),join(modules,namespace),'junction')
  return {service,modules}
}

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

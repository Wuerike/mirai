import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import test from 'node:test'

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

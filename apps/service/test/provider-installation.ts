import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {ApplicationError} from '@mirai/contracts'
import {downloadOfficialAgent, officialAgentSource, writeVerifiedAsset} from '../src/providers/installSources'

const issue=(code:string)=>(error:unknown)=>error instanceof ApplicationError&&error.issue.code===code

test('PACK Receitas oficiais cobrem os quatro clientes nos quatro destinos',()=>{
  const builds=[['win32','x64'],['linux','x64'],['darwin','x64'],['darwin','arm64']]
  const origins={
    claude:'https://downloads.claude.ai/claude-code-releases/2.1.337/',
    codex:'https://github.com/openai/codex/releases/download/rust-v0.177.4/',
    copilot:'https://github.com/github/copilot-cli/releases/download/v1.0.126/',
    opencode:'https://github.com/anomalyco/opencode/releases/download/v1.19.6/',
  }
  for(const [id,origin] of Object.entries(origins)){
    const sources=builds.map(([platform,arch])=>officialAgentSource(id,platform,arch))
    assert.equal(new Set(sources.map(source=>source.url)).size,4)
    for(const [index,source] of sources.entries()){
      assert.ok(source.url.startsWith(origin))
      assert.match(source.sha256,/^[a-f0-9]{64}$/)
      assert.equal(source.entry.split('/').at(-1),id+(index===0?'.exe':''))
    }
  }
})

test('PACK Origem arbitrária, destino inválido e adulteração são recusados',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-source-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const used:string[]=[]
  const signal=new AbortController().signal
  const download=(id:unknown,platform:string,arch:string)=>downloadOfficialAgent(id,platform,arch,join(dir,'asset'),signal,async input=>{
    used.push(String(input))
    return new Response(null,{status:302,headers:{Location:'https://example.test/asset'}})
  })
  await assert.rejects(download('https://example.test/run','linux','x64'),issue('agentInstallSourceUnavailable'))
  await assert.rejects(download('codex','freebsd','x64'),issue('agentInstallSourceUnavailable'))
  await assert.rejects(download('codex','win32','ia32'),issue('agentInstallSourceUnavailable'))
  assert.deepEqual(used,[])
  await assert.rejects(download('codex','linux','x64'),issue('agentInstallSourceUnavailable'))
  assert.deepEqual(used,[officialAgentSource('codex','linux','x64').url])
  const sha=createHash('sha256').update('official').digest('hex')
  await assert.rejects(writeVerifiedAsset(new Response('altered'),join(dir,'bad'),sha,signal),issue('agentInstallIntegrityFailed'))
  const verified=join(dir,'official')
  await writeVerifiedAsset(new Response('official'),verified,sha,signal)
  assert.equal(await readFile(verified,'utf8'),'official')
})

import assert from 'node:assert/strict'
import {join} from 'node:path'
import test from 'node:test'
import {providerNames} from '@mirai/contracts'
import {packageRecord} from '../packaging/file-record.ts'
import {loadPackMatrix,readJson,sourceRevision,targetId,verifyAgentEvidence,verifyInstalledProof,verifyPackMatrix} from '../packaging/pack-evidence.ts'

const root=process.env.MIRAI_PACK_EVIDENCE??'dist/pack-evidence'
const {version}=await readJson('package.json')
const revision=sourceRevision(process.cwd())
assert.ok(revision,'A prova nativa exige a revisão limpa ou MIRAI_PACK_REVISION no código-fonte empacotado')

let evidence
async function matrix(){
  evidence??=(async()=>{
    const rows=await loadPackMatrix(root,version,revision)
    const {sha256}=await packageRecord('dist/service/main.cjs')
    for(const {after} of rows)assert.equal(after.product.service,sha256,'O pacote contém um serviço de outra compilação')
    return rows
  })()
  return evidence
}

test('PACK-055 Quatro pacotes sem clientes e SDKs embutidos',async()=>{
  for(const {target,after} of await matrix()){
    const installed=await readJson(join(root,'installed',targetId(target)+'.json'))
    verifyInstalledProof(installed,after,revision)
  }
})

test('PACK-063 Quatro instaladores menores na mesma arquitetura',async()=>{
  verifyPackMatrix(await matrix(),version,revision)
})

test('PACK-075 Quatro clientes locais iniciam e retomam o mesmo ID',async()=>{
  const candidates=(await matrix()).map(row=>row.after)
  for(const provider of Object.keys(providerNames)){
    const record=await readJson(join(root,'agents',provider+'.json'))
    verifyAgentEvidence(record,provider,candidates,revision)
  }
})

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { verifyTransitions } from '../packaging/verify.mjs'

// Only the installed-app matrix produces these records. No generated or simulated fallback.
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const {version}=JSON.parse(await readFile('package.json','utf8'))
const manualMac=process.env.MIRAI_MAC_MANUAL==='1'
let evidence
async function matrix() {
  evidence ??= verifyTransitions({revision,version,manualMac})
  return evidence
}

test('APPLY-02 o EXE atualiza a pasta do usuário no Windows x64 sem reiniciar o sistema',async()=>{
  const {before,after,second}=(await matrix()).get('win32-x64')
  assert.equal(after.account,before.account)
  assert.equal(second.file,'Mirai-'+version+'-windows-x64.exe')
  assert.equal(after.version,version)
})

test(manualMac ? 'O PKG manual instala e inicia nos Macs arm64 e x64' : 'APPLY-03 o PKG atualiza Aplicativos nos Macs arm64 e x64',async()=>{
  for (const arch of ['arm64','x64']) {
    const {after,second,installed}=(await matrix()).get('darwin-'+arch)
    assert.equal(second.file,'Mirai-'+version+'-macos-'+arch+'.pkg')
    assert.equal(manualMac ? installed.product.version : after.version,version)
  }
})

test('APPLY-04 APT atualiza o DEB x64 preservando a conta do serviço',async()=>{
  const {before,after,second}=(await matrix()).get('linux-x64')
  assert.equal(after.account,before.account)
  assert.equal(second.file,'Mirai-'+version+'-linux-x64.deb')
  assert.equal(after.version,version)
  assert.notEqual(before.servicePid,after.servicePid)
})

test('APPLY-05 a autorização é do sistema sem captura de credenciais pelo Mirai',async()=>{
  for (const target of manualMac ? ['linux-x64'] : ['linux-x64','darwin-arm64','darwin-x64']) {
    const {denied,result,authorization}=(await matrix()).get(target)
    const mechanism=target==='linux-x64'?'pkexec':'SMAppService'
    assert.deepEqual(denied.authorization,{mechanism,result:'denied'})
    assert.deepEqual(authorization,{mechanism,result:'success'})
    assert.equal(denied.history.at(-1).result,'denied')
    assert.equal(denied.before.version,denied.after.version)
    assert.equal(result,'success')
  }
})

async function automaticTransitions() {
  const rows = [...(await matrix()).values()].filter(record => !record.installed)
  assert.equal(rows.length, manualMac ? 2 : 4, 'Transições automáticas incompletas')
  return rows
}

test('APPLY-06 o instalador bem-sucedido reabre uma única instância na conta e perfil originais',async()=>{
  for (const {before,after} of await automaticTransitions()) {
    assert.equal(after.instances,1)
    assert.notEqual(after.pid,before.pid)
    assert.equal(after.account,before.account)
    assert.equal(after.profile,before.profile)
    assert.equal(after.version,version)
  }
})

test('APPLY-08 atividades, conversas, abas e rascunhos sobrevivem à troca de versão',async()=>{
  for (const {before,after} of await automaticTransitions()) {
    for (const name of ['activity','conversation','tabs','draft']) {
      assert.match(before.data[name],/^[0-9a-f]{64}$/)
      assert.equal(after.data[name],before.data[name])
    }
  }
})

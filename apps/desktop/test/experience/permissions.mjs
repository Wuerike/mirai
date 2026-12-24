import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { message, packCommand, packSelectAccess, packWaitAccess, settingsScreen, waitPaneSelections, withStore } from './shared.mjs'

async function permissionsSettings(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await settingsScreen(page,'sessions')
  await waitFor(page,()=>document.querySelector('.settings-detail select[aria-label="Modo de acesso padrão"]'))
}

test('PERM-01 Uma sessão criada sem preferência começa em Acesso total',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packWaitAccess(page,'Acesso total')
})

test('PERM-02 Preferência vale para novas sessões e preserva o modo das existentes',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packWaitAccess(page,'Acesso total')
  await permissionsSettings(page)
  await page.eval(()=>{
    const select=document.querySelector('.settings-detail select[aria-label="Modo de acesso padrão"]')
    select.value='ask-for-approval'; select.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await page.eval(()=>document.querySelector('.activity-rail button[aria-label="Atividades"]').click())
  await packWaitAccess(page,'Acesso total')
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packWaitAccess(page,'Pedir aprovação')
})

test('PERM-03 Configurações e seletor mostram dois modos em português e inglês',async t=>{
  for(const [locale,label,options] of [['pt-BR','Modo de acesso padrão',['Pedir aprovação','Acesso total']],['en','Default access mode',['Ask for approval','Full access']]]){
    const page=await desktop(t,'scripted',{locale})
    await waitFor(page,()=>document.querySelector('.composer-mode .composer-chip'))
    await page.eval(()=>document.querySelector('.composer-mode .composer-chip').click())
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-mode [role=option] strong')].map(e=>e.textContent)),options)
    await page.key('Escape')
    await page.eval(()=>document.querySelector('.rail-settings').click())
    await settingsScreen(page,'sessions')
    assert.deepEqual(await page.eval(label=>[...document.querySelectorAll('select[aria-label="'+label+'"] option')].map(e=>e.textContent),label),options)
  }
})

test('PERM-05 Seleção de Acesso total pede zero confirmações adicionais',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await packSelectAccess(page,'Acesso total')
  await packWaitAccess(page,'Acesso total')
  assert.equal(await page.eval(()=>document.querySelectorAll('dialog[open]').length),0)
})

test('PERM-06 Troca durante o turno atualiza o seletor sem aviso e preserva a política atual',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'PACK manter turno aberto')
  await waitFor(page,()=>document.querySelector('.composer-stop'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  assert.equal(await page.eval(()=>document.querySelector('.composer-mode [role=status]')),null)
  await withStore(page,store=>assert.deepEqual({...store.sql.prepare('SELECT accessMode,next_access_mode FROM chat_sessions').get()},
    {accessMode:'full-access',next_access_mode:'ask-for-approval'}))
  await writeFile(join(page.dir,'pack-release'),'')
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  await message(page,'AUTOR Claude depois da troca')
  await withStore(page,store=>assert.deepEqual({...store.sql.prepare('SELECT accessMode,next_access_mode FROM chat_sessions').get()},
    {accessMode:'ask-for-approval',next_access_mode:null}))
})

const pendingApproval = page => waitFor(page,()=>document.querySelector('.request-card.approval.pending'))
const approvalText = page => page.eval(() => document.querySelector('.request-card.approval.pending .request-scope').textContent)
const approvalButtons = page => page.eval(() => [...document.querySelectorAll('.request-card.approval.pending .request-actions button')].map(button=>button.textContent))
async function chooseApproval(page, label) {
  await page.eval(label=>[...document.querySelectorAll('.request-card.approval.pending button')].find(button=>button.textContent===label).click(),label)
  if(label==='Negar')await page.eval(()=>document.querySelector('.request-card.approval.pending .request-deny button[type=submit]').click())
  await waitFor(page,()=>!document.querySelector('.request-card.approval.pending'))
}

test('PERM-08 Configurações não oferece pré aprovações e sessões não compartilham concessões',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await message(page,'PACK testar escrita primeira.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Permitir na sessão')
  assert.equal((await packAccessResult(page,'primeira.txt')).success,true)
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await message(page,'PACK testar escrita outra.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Negar')
  assert.equal((await packAccessResult(page,'outra.txt')).success,false)
  await permissionsSettings(page)
  assert.equal(await page.eval(()=>!!document.querySelector('[data-settings-page=tools],.tool-policy')),false)
  await assert.rejects(packCommand(page,'tools.policy',{environmentId:page.scope.environmentId}),/Comando desconhecido: tools.policy/)
})

test('APROV-05 Cartão revela a ferramenta liberada e o alcance completo do terminal antes da decisão',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  const first=process.platform==='win32'?'echo terminal-ok':'printf terminal-ok'
  const another=process.platform==='win32'?'cd':'pwd'
  const labels=['Permitir uma vez','Permitir na sessão','Negar']
  await message(page,'PACK testar terminal '+first)
  await pendingApproval(page)
  assert.deepEqual(await approvalButtons(page),labels)
  assert.match(await approvalText(page),/qualquer comando de terminal nesta sessão/)
  await chooseApproval(page,'Permitir na sessão')
  assert.equal(JSON.parse((await packAccessResult(page,first)).output).stdout.replace(/\r?\n$/, ''),'terminal-ok')
  await message(page,'PACK testar terminal '+another)
  assert.equal((await packAccessResult(page,another)).success,true)
  await message(page,'PACK testar escrita edição.txt')
  await pendingApproval(page)
  assert.deepEqual(await approvalButtons(page),labels)
  assert.match(await approvalText(page),/futuras chamadas de mirai_file nesta sessão/)
  await chooseApproval(page,'Permitir uma vez')
  assert.equal((await packAccessResult(page,'edição.txt')).success,true)
  await message(page,'PACK testar escrita negada.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Negar')
  assert.equal((await packAccessResult(page,'negada.txt')).success,false)
})

async function packAccessResult(page, subject) {
  const trace = join(page.dir,'pack-access-results.jsonl')
  for (let i=0;i<160;i++) {
    const contents = await readFile(trace,'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
      return ''
    })
    const result = contents.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)).find(row=>row.path===subject)
    if (result) return result
    await new Promise(resolve => setTimeout(resolve,25))
  }
  assert.fail(`Chamada de ferramenta ausente para ${subject}`)
}

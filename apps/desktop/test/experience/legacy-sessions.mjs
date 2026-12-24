import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { handoffPage, packCommand, withStore } from './shared.mjs'

test('VIDA-06 Interface e serviço removem Ramificar daqui Voltar até aqui e Continuar no chat', async t => {
  const page=await handoffPage(t)
  const {buttons,copy}=await page.eval(()=>({
    buttons:[...document.querySelectorAll('.user-actions button')].map(button=>button.textContent.trim()),
    copy:!!document.querySelector('.user-actions button[aria-label="Copiar mensagem"]'),
  }))
  assert.equal(copy,true)
  assert.ok(!buttons.includes('Voltar até aqui'))
  assert.ok(!buttons.includes('Ramificar daqui'))
  const session=await withStore(page,store=>store.events(0).find(e=>e.kind==='session.opened').target)
  for(const action of ['chat.fork','chat.rewind']){
    await assert.rejects(page.eval((action,target)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload:{}}),action,session),
      new RegExp('Comando desconhecido: '+action))
  }
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const terminal=await page.eval(scope=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'terminal.list',target:scope,payload:{}}),page.scope)
  const term=terminal.terminals[0]
  assert.ok(term?.id)
  if(process.platform==='linux'){
    const cli=join(page.dir,'claude-fixture.cjs'), thread=crypto.randomUUID()
    await writeFile(cli,"process.stdin.resume()")
    await packCommand(page,'terminal.write',page.scope,{id:term.id,input:`node "${cli}" --session-id ${thread}\r`})
    await t.waitFor(async()=>{
      const {terminals}=await packCommand(page,'terminal.list',page.scope)
      assert.equal(terminals.find(entry=>entry.id===term.id)?.claude?.sessionId,thread)
    })
    // The previous control refreshed its terminal information once a second.
    await new Promise(resolve=>setTimeout(resolve,1200))
  }
  assert.equal(await page.eval(()=>[...document.querySelectorAll('.terminal-view button')].some(button=>button.textContent.includes('Continuar no chat'))),false)
  await assert.rejects(page.eval((target,terminalId)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'chat.adopt',target,payload:{terminalId}}),page.scope,term.id),
    /Comando desconhecido: chat.adopt/)
})

test('REV REC-03 histórico legado reaberto expande o texto integral pelo identificador',async t=>{
  const page=await handoffPage(t),text='  Trecho exato\nsegunda linha  '
  await withStore(page,store=>{
    const target=store.events(0).find(e=>e.kind==='session.opened').target
    const put=(kind,payload)=>store.append({target,operationId:crypto.randomUUID()},kind,payload)
    put('chat.message',{role:'user',text})
    put('chat.message',{role:'user',text,handoffId:'historica',at:Date.now()})
    put('handoff.pending',{id:'historica',source:'claude',destination:'codex'})
    put('handoff.delivered',{id:'historica',source:'claude',destination:'codex'})
  })
  await page.restart()
  await waitFor(page,()=>document.querySelector('.handoff-receipt[data-state=delivered] summary'))
  assert.equal(await page.eval(()=>document.querySelectorAll('.handoff-receipt').length),1)
  assert.equal(await page.eval(text=>[...document.querySelectorAll('.user-bubble')].filter(el=>el.textContent===text).length,text),1)
  await page.eval(()=>document.querySelector('.handoff-receipt summary').click())
  assert.equal(await page.eval(()=>document.querySelector('.handoff-receipt[open] pre').textContent),text)
})

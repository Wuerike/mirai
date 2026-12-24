import { readShortcutSources, shortcuts as openShortcutSettings } from '../shortcuts.mjs'
import { expectedShortcuts, inventoryId } from '../shortcut-inventory.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { captureReview, openRecorder, searchShortcuts, shortcutPage } from './shared.mjs'

test('REV NAV-01 contagem anunciada inclui todos os resultados do filtro antes do agrupamento',async t=>{
  const page=await desktop(t)
  const expected=expectedShortcuts(await readShortcutSources(page))
  await openShortcutSettings(page)
  for(const term of ['', 'Editor de código','Mover separador à esquerda','Ctrl+S']){
    if(term)await searchShortcuts(page,term)
    const ids=[...expected].filter(([,fields])=>fields.join(' ').toLowerCase().includes(term.toLowerCase())).map(([id])=>id)
    assert.ok(ids.length>0,term)
    if(term==='Editor de código')assert.ok(ids.length>100)
    await waitFor(page,()=>document.querySelectorAll('[data-command-id]').length>0)
    const actual=await page.eval(()=>[...document.querySelectorAll('[data-command-id]')].map(row=>({id:row.dataset.commandId,bindings:[...row.querySelectorAll('[data-binding-id]')].map(item=>item.dataset.bindingId)})))
    assert.equal(new Set(actual.map(row=>row.id)).size,actual.length)
    const bindings=new Set(actual.flatMap(row=>row.bindings).map(inventoryId))
    for(const id of ids)if(id!=='terminal.input'&&expected.get(id)?.[2]!=='—')assert.ok(bindings.has(id),term+' '+id)
    assert.equal(await page.eval(()=>document.querySelector('.shortcut-count[role=status]').textContent),actual.length===1?'1 comando encontrado':actual.length+' comandos encontrados')
  }
})
test('REV NAV-02 limpar busca sem resultados restaura lista e foco na pesquisa',async t=>{
  const page=await shortcutPage(t)
  const count=await page.eval(()=>document.querySelectorAll('[data-command-id]').length)
  await searchShortcuts(page,'zzznenhumatalho')
  await waitFor(page,()=>document.querySelector('.shortcut-count')?.textContent==='Nenhum comando encontrado')
  assert.equal(await page.eval(()=>document.querySelectorAll('[data-command-id]').length),0)
  await captureReview(page,'busca-atalhos.png')
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Limpar busca').click())
  await waitFor(page,n=>document.activeElement.type==='search' && !document.activeElement.value &&
    document.querySelectorAll('[data-command-id]').length===n && document.querySelector('.shortcut-count').textContent===n+' comandos encontrados',count)
})
test('REV NAV-03 último comando editável do catálogo pode ser encontrado e editado',async t=>{
  const page=await shortcutPage(t)
  // The catalog ends with the native menu followed by the read-only terminal entry.
  const last=(await page.menuShortcuts()).at(-1)
  assert.ok(last?.role)
  const id='native.'+last.role,name=last.label
  assert.equal(await page.eval(()=>document.querySelector('[data-command="terminal.input"] button')===null),true)
  assert.ok(await page.eval(id=>!!document.querySelector('[data-command="'+id+'"] button'),id))
  assert.ok(await page.eval(()=>document.querySelectorAll('.shortcut-group:not([open])').length>1))
  await searchShortcuts(page,name)
  await page.eval(id=>document.querySelector('[data-command="'+id+'"] button').focus(),id)
  assert.equal(await page.eval(()=>document.activeElement?.closest('[data-command]')?.dataset.command),id)
  await page.key('Enter')
  await waitFor(page,name=>document.querySelector('[data-shortcut-editor]')?.closest('[data-command-id]')?.querySelector('strong')?.textContent===name,name)
  await page.chord('Ctrl+Alt+F12')
  await page.eval(()=>document.querySelector('[data-apply-key]').focus())
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-apply-key]')),true)
  await page.key('Enter')
  await waitFor(page,id=>!document.querySelector('[data-shortcut-editor]') && document.querySelector('[data-command="'+id+'"] [data-key-display]')?.dataset.keyDisplay==='Ctrl+Alt+F12',id)
})
test('REV NAV-04 Tab e Shift Tab navegam pelos controles sem gravar atalhos por acidente',async t=>{
  const page=await shortcutPage(t)
  await openRecorder(page,'tabs.prev')
  await page.chord('Tab')
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-key-capture]')),false)
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Left')
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.chord('Shift+Tab')
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-key-capture]')),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
})
test('REV NAV-05 Escape cancela em navegação e foca o comando original',async t=>{
  const page=await shortcutPage(t)
  await openRecorder(page,'tabs.next')
  await page.chord('Ctrl+Alt+F10')
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]') && document.activeElement.matches('[data-command="tabs.next"] button'))
  assert.equal(await page.eval(()=>document.activeElement.textContent),'Right')
})
test('REV NAV-06 captura explícita permite Tab Shift Tab e Escape e detecta conflitos por contexto',async t=>{
  const page=await shortcutPage(t)
  async function capture(id,key){
    await openRecorder(page,id)
    await page.eval(()=>[...document.querySelectorAll('[data-shortcut-editor] button')].find(b=>b.textContent==='Capturar tecla de navegação').click())
    await waitFor(page,()=>document.activeElement.matches('[data-key-capture]'))
    await page.chord(key)
    await waitFor(page,key=>document.querySelector('[data-key-capture]')?.value===key,key)
  }
  for(const [id,key] of [['tabs.prev','Tab'],['tabs.next','Shift+Tab'],['tabs.first','Escape'],['resize.left','Tab']]){
    await capture(id,key)
    await page.eval(()=>document.querySelector('[data-apply-key]').click())
    await waitFor(page,(id,key)=>!document.querySelector('[data-shortcut-editor]') && document.querySelector('[data-command="'+id+'"] [data-key-display]').dataset.keyDisplay===key,id,key)
  }
  await capture('tabs.remove','Tab')
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Aba anterior/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog'))
})

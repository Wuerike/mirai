import assert from 'node:assert/strict'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activityWithSessions, clickTabLabel, message, splitByDrag, waitPaneSelections } from './shared.mjs'

test('Foco limita busca e seleção aos chats em painéis divididos',async t=>{
  const page=await activityWithSessions(t,2)
  await message(page,'mensagem exclusiva direita')
  await clickTabLabel(page,'Sessão 1')
  await message(page,'mensagem exclusiva esquerda')
  await clickTabLabel(page,'Sessão 2')
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  for(const [pane,word,other] of [['primary','esquerda','direita'],['secondary','direita','esquerda']]){
    await page.eval(pane=>document.querySelector('.workspace-pane-content[data-pane="'+pane+'"]').focus(),pane)
    await page.chord('Mod+A')
    const selection=await page.eval(()=>window.getSelection().toString())
    assert.ok(selection.includes('mensagem exclusiva '+word))
    assert.ok(!selection.includes('mensagem exclusiva '+other))
    await page.chord('Mod+F')
    await waitFor(page,pane=>document.activeElement?.closest('.workspace-pane-content')?.dataset.pane===pane&&document.activeElement.matches('.content-find input'),pane)
    await page.type('mensagem exclusiva '+word)
    await waitFor(page,()=>/^1\/[1-9]\d*$/.test(document.querySelector('.content-find [role=status]')?.textContent??''))
    await page.key('Escape')
  }
  await page.eval(()=>{window.getSelection().removeAllRanges();document.querySelector('.rail-settings').focus()})
  await page.chord('Mod+A')
  assert.equal(await page.eval(()=>window.getSelection().toString()),'')
})

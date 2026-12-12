import assert from 'node:assert/strict'
import test from 'node:test'
import {desktop,waitFor} from './harness.mjs'

async function shortcuts(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await page.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  await waitFor(page,()=>document.querySelector('[data-command="terminal.input"]') || document.querySelector('.settings-detail [role=alert]'))
  const error=await page.eval(()=>document.querySelector('.settings-detail [role=alert]')?.textContent)
  assert.equal(error,undefined)
}

test('KEYS-01 catálogo lista ação combinação efetiva e contexto do app e dos editores',async t=>{
  const page=await desktop(t)
  await shortcuts(page)
  const rows=await page.eval(()=>[...document.querySelectorAll('[data-command]')].map(tr=>[tr.dataset.command,tr.textContent,tr.querySelector('kbd').textContent]))
  const find=id=>rows.find(([key])=>key.startsWith(id))
  assert.match(find('file.save')[1],/Salvar arquivo.*Visualização de arquivo.*(Ctrl|Cmd)\+S/)
  assert.ok(rows.filter(([key])=>key.startsWith('monaco:')).length>240)
  assert.ok(find('monaco:actions.find:')[2])
  assert.match(find('markdown:bold.')[1],/Negrito.*Documento Markdown.*(Ctrl|Cmd)\+B/)
  assert.match(find('native.reload')[2],/(Ctrl|Cmd)\+R/)
  assert.match(find('terminal.input')[1],/Entrada do shell/)
})

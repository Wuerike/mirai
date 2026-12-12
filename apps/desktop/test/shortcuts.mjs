import { seedProjects } from './git-explorer.mjs'
import {readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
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

async function changeKey(page,id,chord,apply=true){
  await page.eval(prefix=>[...document.querySelectorAll('[data-command]')].find(row=>row.dataset.command.startsWith(prefix)).querySelector('button').click(),id)
  await waitFor(page,()=>document.activeElement?.hasAttribute('data-key-capture'))
  await page.chord(chord)
  if(apply){
    const alert=await page.eval(()=>document.querySelector('dialog [role=alert]')?.textContent)
    assert.equal(alert,undefined)
    await page.eval(()=>document.querySelector('[data-apply-key]').click())
    await waitFor(page,()=>!document.querySelector('[data-key-capture]'))
  }
}
async function activity(page){
  await page.eval(()=>document.querySelector('.activity-rail [title="Atividades"]').click())
  await waitFor(page,()=>document.querySelector('.activity-manage'))
}
async function openFile(page,name){
  await page.eval(()=>document.querySelector('[aria-label="Mostrar explorador"]')?.click())
  await waitFor(page,name=>[...document.querySelectorAll('.tree-name')].some(e=>e.textContent===name),name)
  await page.eval(name=>[...document.querySelectorAll('.tree-name')].find(e=>e.textContent===name).click(),name)
}
const editFocus=page=>page.eval(()=>document.querySelector('.code-editor .monaco-editor [role=textbox]').focus())

test('KEYS-02 remapeamento substitui a combinação e persiste após reiniciar',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'],{'nota.md':'abcdef\n'})
  await shortcuts(page)
  await changeKey(page,'file.mode','Ctrl+Alt+F8')
  await changeKey(page,'native.reload','Ctrl+Alt+F6')
  await changeKey(page,'monaco:actions.find:','Ctrl+Alt+F7')
  await changeKey(page,'markdown:bold.','Ctrl+Alt+F9')
  await page.restart()
  assert.equal((await page.menuShortcuts()).find(row=>row.role==='reload').accelerator,'Ctrl+Alt+F6')
  await openFile(page,'nota.md')
  await waitFor(page,()=>document.querySelector('.md-document'))
  await page.eval(()=>document.querySelector('.md-document').focus())
  await page.selectAll()
  await page.chord('Mod+B')
  assert.equal(await page.eval(()=>!!document.querySelector('.md-document strong')),false)
  await page.chord('Ctrl+Alt+F9')
  await waitFor(page,()=>document.querySelector('.md-document strong')?.textContent==='abcdef')
  await page.chord('Mod+Shift+V')
  assert.equal(await page.eval(()=>!!document.querySelector('.md-document')),true)
  await page.chord('Ctrl+Alt+F8')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor [role=textbox]'))
  await editFocus(page)
  await page.chord('Mod+F')
  assert.equal(await page.eval(()=>!!document.querySelector('.find-widget.visible')),false)
  await page.chord('Ctrl+Alt+F7')
  await waitFor(page,()=>document.querySelector('.find-widget.visible'))
})

test('KEYS-03 conflito em contexto sobreposto é identificado antes da substituição',async t=>{
  const page=await desktop(t)
  await shortcuts(page)
  await changeKey(page,'file.mode','Mod+S',false)
  assert.match(await page.eval(()=>document.querySelector('dialog [role=alert]').textContent),/Salvar arquivo/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  assert.match(await page.eval(()=>document.querySelector('[data-command="file.mode"] kbd').textContent),/Shift\+V/)
})

test('KEYS-04 restauração aplica os atalhos originais',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'],{'nota.md':'abcdef\n'})
  await shortcuts(page)
  await changeKey(page,'file.mode','Ctrl+Alt+F8')
  await page.eval(()=>document.querySelector('[data-reset-keys]').click())
  await waitFor(page,()=>document.querySelector('[data-command="file.mode"] kbd').textContent.endsWith('Shift+V'))
  await activity(page)
  await openFile(page,'nota.md')
  await waitFor(page,()=>document.querySelector('.md-document'))
  await page.eval(()=>document.querySelector('.md-document').focus())
  await page.chord('Ctrl+Alt+F8')
  assert.equal(await page.eval(()=>!!document.querySelector('.md-document')),true)
  await page.chord('Mod+Shift+V')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor'))
})

test('KEYS-06 foco no terminal entrega as combinações próprias ao shell',async t=>{
  const page=await desktop(t)
  await shortcuts(page)
  await changeKey(page,'app.close','Ctrl+Alt+F8')
  await activity(page)
  await page.eval(()=>document.querySelector('[aria-label="Nova aba"]').click())
  await page.eval(()=>[...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el=>el.textContent==='Novo terminal').click())
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const file=join(page.dir,'terminal-keys.txt')
  const line=process.platform==='win32'?`"${process.execPath}" "${resolve('apps/desktop/test/terminal-input.cjs')}" "${file}" raw\r`:
    `stty -icanon -echo -isig; printf 'READY%s\\n' raw; dd bs=1 count=3 of='${file}' 2>/dev/null; stty sane; printf 'DONE%s\\n' raw\r`
  await page.eval(async (target,input)=>{
    const send=(action,payload)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload})
    const {terminals}=await send('terminal.list',{})
    await send('terminal.write',{id:terminals[0].id,input})
  },page.scope,line)
  await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('READYraw'))
  await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
  for(const combo of ['Ctrl+W','Ctrl+R','Ctrl+C'])await page.chord(combo)
  if(process.platform==='win32')await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('DONEraw'))
  assert.deepEqual([...(await readFile(file))],[23,18,3])
})

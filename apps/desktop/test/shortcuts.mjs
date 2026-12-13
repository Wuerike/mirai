import {writeFileSync} from 'node:fs'
import { seedProjects } from './git-explorer.mjs'
import {readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import {appCommands,markdownCommands,monacoCommands} from './shortcut-inventory.mjs'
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
  await page.eval(()=>{window.MonacoEnvironment={globalAPI:true}})
  await seedProjects(page,['Api'],{'nota.md':'exemplo'})
  await openFile(page,'nota.md')
  await waitFor(page,()=>document.querySelector('.md-document')?.editor)
  const markdown=await page.eval(markdownCommands)
  await page.eval(()=>document.querySelector('.md-document').focus())
  await page.chord('Mod+Shift+V')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor'))
  const monaco=await page.eval(monacoCommands)
  const native=await page.menuShortcuts()
  await shortcuts(page)
  const rows=await page.eval(()=>[...document.querySelectorAll('[data-command]')].map(tr=>{
    const context=tr.cells[1]
    return [tr.dataset.command,tr.cells[0].textContent,context.firstChild.textContent,tr.querySelector('kbd').textContent,
      [...context.querySelectorAll('small')].map(el=>el.textContent).join(' ')]
  }))
  const mod=process.platform==='darwin'?'cmd':'ctrl'
  const normalize=chord=>chord.toLowerCase().split(' ').map(part=>{
    const aliases={mod,cmdorctrl:mod,commandorcontrol:mod,command:'cmd',control:'ctrl',option:'alt',meta:'cmd',esc:'escape'}
    const keys=part.split('+').map(k=>aliases[k]??k.replace(/^arrow/,''))
    return [...keys.slice(0,-1).sort(),keys.at(-1)].join('+')
  }).join(' ')
  const actual=new Map(rows.map(([id,label,scope,key,when])=>[id,[label,scope,normalize(key),when]]))
  assert.equal(actual.size,rows.length,'duplicate command rows')
  const expected=new Map()
  function check(id,label,scope,key,when=''){
    expected.set(id,[label,scope,normalize(key||'—'),when])
  }
  for(const row of appCommands)check(...row)
  for(const row of monaco)check(...row)
  for(const item of native)check('native.'+item.role,item.label,'Menu da janela',item.accelerator,item.registered===false?'Navegação nativa':'')
  const labels={bold:'Negrito',italic:'Itálico',strike:'Tachado',code:'Código',heading:'Título',paragraph:'Texto',
    table:'Tabela',blockquote:'Citação',codeBlock:'Bloco de código',taskList:'Tarefas',orderedList:'Lista numerada',bulletList:'Lista',hardBreak:'Quebra de linha'}
  // Extension IDs include a platform spelling of the key. Plugin IDs retain Mod in their ID.
  for(const [extension,chord] of markdown){
    const plugin=['tableEditing','gapCursor','ProseMirror'].includes(extension)
    const idPrefix='markdown:'+extension+'.'
    const id=rows.find(([id])=>id.startsWith(idPrefix) && normalize(id.slice(idPrefix.length))===normalize(chord))?.[0]
    assert.ok(id,'missing '+extension+' '+chord)
    check(id,plugin?extension:labels[extension]??extension,'Documento Markdown',chord,extension)
  }
  assert.deepEqual([...actual.keys()].sort(),[...expected.keys()].sort())
  for(const [id,fields] of expected)assert.deepEqual(actual.get(id),fields,id)
  t.diagnostic(`Catálogo conferido: ${appCommands.length} entradas do app e shell, ${new Set(monaco.map(row=>row[0])).size} Monaco, ${rows.filter(row=>row[0].startsWith('markdown:')).length} Markdown e ${native.length} menu.`)
})

async function changeKey(page,id,chord,apply=true){
  await page.eval(prefix=>{
    const row=[...document.querySelectorAll('[data-command]')].find(row=>row.dataset.command.startsWith(prefix))
    const group=row.closest('details')
    if(group&&!group.open)group.querySelector('summary').click()
    row.querySelector('button').click()
  },id)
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
  await waitFor(page,()=>document.querySelector('[role=tab][title="Arquivos"]'))
  await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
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
  const originalMenu=(await page.menuShortcuts()).find(row=>row.role==='reload')
  const changes=[['file.mode','Ctrl+Alt+F8'],['markdown:bold.','Ctrl+Alt+F9'],
    ['monaco:actions.find:','Ctrl+Alt+F7'],['native.reload','Ctrl+Alt+F6']]
  const rendered=()=>page.eval(prefixes=>prefixes.map(prefix=>[...document.querySelectorAll('[data-command]')]
    .find(row=>row.dataset.command.startsWith(prefix)).querySelector('kbd').textContent),changes.map(([id])=>id))
  const originals=await rendered()
  for(const [id,chord] of changes)await changeKey(page,id,chord)
  assert.deepEqual(await rendered(),changes.map(([,key])=>key))
  async function exercise(markdownKey,modeKey,findKey,unused){
    await activity(page)
    await openFile(page,'nota.md')
    await waitFor(page,()=>document.querySelector('.md-document'))
    await page.eval(()=>document.querySelector('.md-document').focus())
    await page.selectAll()
    const bold=()=>page.eval(()=>!!document.querySelector('.md-document strong'))
    const initial=await bold()
    if(unused){
      await page.chord('Ctrl+Alt+F9')
      assert.equal(await bold(),initial)
    }
    await page.chord(markdownKey)
    assert.equal(await bold(),!initial)
    if(unused){
      await page.chord('Ctrl+Alt+F8')
      assert.ok(await page.eval(()=>!!document.querySelector('.md-document')))
    }
    await page.chord(modeKey)
    await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor [role=textbox]'))
    await editFocus(page)
    if(unused){
      await page.chord('Ctrl+Alt+F7')
      assert.equal(await page.eval(()=>!!document.querySelector('.find-widget.visible')),false)
    }
    await page.chord(findKey)
    await waitFor(page,()=>document.querySelector('.find-widget.visible'))
    await page.key('Escape')
    await page.chord(modeKey)
    await waitFor(page,()=>document.querySelector('.md-document'))
  }
  async function reloadWithMenu(key){
    const before=await page.eval(()=>performance.timeOrigin)
    assert.equal(await page.menuKey(key),'reload')
    await waitFor(page,old=>performance.timeOrigin!==old && document.querySelector('.rail-settings'),before)
  }
  await exercise('Ctrl+Alt+F9','Ctrl+Alt+F8','Ctrl+Alt+F7',false)
  await reloadWithMenu('Ctrl+Alt+F6')
  await shortcuts(page)
  await page.eval(()=>document.querySelector('[data-reset-keys]').click())
  await waitFor(page,()=>document.querySelector('[data-reset-keys]').disabled)
  assert.deepEqual(await rendered(),originals)
  assert.deepEqual((await page.menuShortcuts()).find(row=>row.role==='reload'),originalMenu)
  assert.equal(await page.menuKey('Ctrl+Alt+F6'),null)
  await exercise('Mod+B','Mod+Shift+V','Mod+F',true)
  await reloadWithMenu(originalMenu.accelerator)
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

test('KEYS-05 Alt+Z alterna quebra visual e preserva o texto no editor e nos diffs',async t=>{
  const page=await desktop(t)
  const before='prefixo-'+'12345'.repeat(110)+'-antigo\nfim'
  const after='prefixo-'+'12345'.repeat(125)+'-novo\nfim'
  const [{path}]=await seedProjects(page,['Api'],{'longo.txt':before})
  writeFileSync(join(path,'longo.txt'),after)
  await openFile(page,'longo.txt')
  async function copyModel(selector){
    await page.eval(s=>document.querySelector(s+' [role=textbox]').focus(),selector)
    await page.selectAll()
    return page.eval(()=>{
      const transfer=new DataTransfer()
      document.activeElement.dispatchEvent(new ClipboardEvent('copy',{clipboardData:transfer,bubbles:true,cancelable:true,composed:true}))
      return transfer.getData('text/plain').replaceAll('\r','')
    })
  }
  async function verifyMonaco(selector,key){
    const fullLine=after.split('\n')[0]
    // Inline Monaco also renders deletions inside its modified pane. A full modified
    // line survives in one rendered row only while wrapping is off.
    const contains=(selector,expected)=>[...document.querySelectorAll(selector+' .view-lines .view-line')].some(row=>row.textContent===expected)
    await waitFor(page,contains,selector,fullLine)
    assert.equal(await copyModel(selector),after)
    await page.chord(key)
    await waitFor(page,(s,line)=>{
      const lines=[...document.querySelectorAll(s+' .view-lines .view-line')].map(row=>row.textContent)
      return lines.length>2&&!lines.includes(line)&&lines.some(part=>part.endsWith('-novo'))
    },selector,fullLine)
    assert.equal(await copyModel(selector),after)
    await page.chord(key)
    await waitFor(page,contains,selector,fullLine)
  }
  async function fullDiff(){
    await page.eval(()=>document.querySelector('[role=tab][title="Alterações"]').click())
    await waitFor(page,()=>document.querySelector('.change-file[title="longo.txt"]'))
    await page.eval(()=>document.querySelector('.change-file[title="longo.txt"]').click())
  }
  await verifyMonaco('.code-editor','Alt+Z')
  await fullDiff()
  await verifyMonaco('.editor.modified','Alt+Z')
  await page.eval(()=>document.querySelector('[data-diff-mode=split]').click())
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor.side-by-side'))
  await verifyMonaco('.editor.modified','Alt+Z')
  await shortcuts(page)
  await changeKey(page,'wrap.toggle','Mod+K',false)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  assert.match(await page.eval(()=>document.querySelector('dialog [role=alert]').textContent),/Editor de código/)
  await page.chord('Ctrl+Alt+F8')
  await page.eval(()=>document.querySelector('[data-apply-key]').click())
  await waitFor(page,()=>!document.querySelector('[data-key-capture]'))
  await activity(page)
  await openFile(page,'longo.txt')
  await waitFor(page,()=>document.querySelector('.code-editor .view-line'))
  await editFocus(page)
  await page.chord('Alt+Z')
  assert.equal(await page.eval(()=>document.querySelector('.code-editor').dataset.wrap),'false')
  await verifyMonaco('.code-editor','Ctrl+Alt+F8')
  await fullDiff()
  for(const mode of ['unified','split']){
    await waitFor(page,mode=>document.querySelector('[data-diff-mode="'+mode+'"]'),mode)
    await page.eval(mode=>document.querySelector('[data-diff-mode="'+mode+'"]').click(),mode)
    await waitFor(page,mode=>document.querySelector('.monaco-diff-editor')?.classList.contains('side-by-side')===(mode==='split'),mode)
    await verifyMonaco('.editor.modified','Ctrl+Alt+F8')
    if(mode==='split')assert.equal(await copyModel('.editor.original'),before)
  }
  await page.eval(()=>document.querySelector('button[aria-label="Abrir diff do projeto Api"]').click())
  async function verifyPatch(mode,fragment,partial){
    await waitFor(page,mode=>document.querySelector('[data-diff-mode="'+mode+'"]'),mode)
    await page.eval(mode=>document.querySelector('[data-diff-mode="'+mode+'"]').click(),mode)
    await waitFor(page,mode=>document.querySelector('.patch-layout.'+mode+' .added .patch-code'),mode)
    const heights=()=>document.querySelector('.patch-line.added .patch-code').getBoundingClientRect().height
    const height=await page.eval(heights)
    await page.eval(()=>document.querySelector('.patch-layout').focus())
    await page.chord('Ctrl+Alt+F8')
    await waitFor(page,h=>document.querySelector('.patch-line.added .patch-code').getBoundingClientRect().height>h,height)
    assert.equal(await page.eval(()=>document.querySelector('.patch-line.added .patch-code').textContent),fragment)
    if(partial)assert.ok(await page.eval(()=>document.querySelector('.patch-gap').textContent.includes('omitidas')))
    if(mode==='split'){
      const coordinates=await page.eval(()=>[...document.querySelectorAll('.patch-pane')].map(pane=>[...pane.children].map(row=>Math.round(row.getBoundingClientRect().top))))
      assert.deepEqual(coordinates[0],coordinates[1])
    }
    await page.chord('Ctrl+Alt+F8')
    await waitFor(page,h=>document.querySelector('.patch-line.added .patch-code').getBoundingClientRect().height===h,height)
  }
  for(const mode of ['split','unified'])await verifyPatch(mode,after.split('\n')[0],false)
  await page.eval(()=>document.querySelector('[role=tab][title="Sessão 1"]').click())
  await waitFor(page,()=>document.querySelector('#chat-message'))
  await page.eval(()=>document.querySelector('#chat-message').focus())
  await page.type('Mostrar trechos');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.turn-fold'))
  await page.eval(()=>document.querySelector('.turn-fold[aria-expanded=false]')?.click())
  await waitFor(page,()=>document.querySelector('.tool-toggle'))
  await page.eval(()=>document.querySelector('.tool-toggle').click())
  for(const mode of ['split','unified'])await verifyPatch(mode,'depois'+'ab'.repeat(1800),true)
})

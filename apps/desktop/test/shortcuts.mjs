import {writeFileSync} from 'node:fs'
import { seedProjects } from './git-explorer.mjs'
import {readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import {appCommands,expectedShortcuts,inventoryId,inventoryKey,markdownCommands,monacoCommands} from './shortcut-inventory.mjs'
import {desktop,waitFor} from './harness.mjs'

export async function shortcuts(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await page.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  await waitFor(page,()=>document.querySelector('[data-command="terminal.input"]') || document.querySelector('.settings-detail [role=alert]'))
  const error=await page.eval(()=>document.querySelector('.settings-detail [role=alert]')?.textContent)
  assert.equal(error,undefined)
}

export async function readShortcutSources(page){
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
  return {markdown,monaco,native}
}

test('KEYS-01 catálogo lista ação combinação efetiva e contexto do app e dos editores',async t=>{
  const page=await desktop(t)
  const sources=await readShortcutSources(page)
  await shortcuts(page)
  const rows=await page.eval(()=>[...document.querySelectorAll('[data-binding-id]')].map(row=>{
    const action=row.closest('[data-command-id]')
    return [row.dataset.bindingId,action.querySelector('strong').textContent,row.querySelector('.shortcut-condition').textContent,row.querySelector('[data-key-display]').dataset.keyDisplay]
  }))
  const actual=new Map(rows.map(([id,label,context,key])=>[inventoryId(id),[label,context,inventoryKey(key)]]))
  const expected=expectedShortcuts(sources)
  for(const [id,fields] of expected){
    if(id==='terminal.input')continue
    if(fields[2]==='—'){assert.ok(await page.eval(id=>!!document.querySelector('[data-command="'+id+'"]'),id),id);continue}
    const binding=actual.get(id)
    assert.ok(binding,id+' '+JSON.stringify(fields))
    assert.equal(binding[2],fields[2],id)
    assert.ok(binding[1].includes(fields[1]),id)
  }
  const actionIds=await page.eval(()=>[...document.querySelectorAll('[data-command-id]')].map(row=>row.dataset.commandId))
  assert.equal(new Set(actionIds).size,actionIds.length,'duplicate action rows')
  assert.ok(await page.eval(()=>!!document.querySelector('[data-command="terminal.input"]')))
  t.diagnostic(`Catálogo conferido: ${appCommands.length} entradas do app e shell, ${new Set(sources.monaco.map(row=>row[0])).size} Monaco, ${rows.filter(row=>row[0].startsWith('markdown:')).length} Markdown e ${sources.native.length} menu.`)
})

async function changeKey(page,id,chord,apply=true){
  await page.eval(prefix=>{
    const row=[...document.querySelectorAll('[data-command]')].find(row=>row.dataset.command.startsWith(prefix))
    const group=row.closest('details')
    if(group&&!group.open)group.querySelector('summary').click()
  },id)
  await waitFor(page,prefix=>[...document.querySelectorAll('[data-command]')].find(row=>row.dataset.command.startsWith(prefix))?.closest('details')?.open,id)
  await page.eval(prefix=>{
    const row=[...document.querySelectorAll('[data-command]')].find(row=>row.dataset.command.startsWith(prefix))
    const opener=row.querySelector('.shortcut-chip')??row.querySelector('[data-add-shortcut]')??row.querySelector('button')
    opener.focus();opener.click()
  },id)
  await waitFor(page,()=>document.activeElement?.hasAttribute('data-key-capture'))
  await page.chord(chord)
  if(apply){
    const alert=await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]')?.textContent)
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
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Salvar arquivo/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  assert.match(await page.eval(()=>document.querySelector('[data-command="file.mode"] [data-key-display]').dataset.keyDisplay),/Shift\+V/)
})

test('KEYS-04 restauração aplica os atalhos originais',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'],{'nota.md':'abcdef\n'})
  await shortcuts(page)
  const originalMenu=(await page.menuShortcuts()).find(row=>row.role==='reload')
  const changes=[['file.mode','Ctrl+Alt+F8'],['markdown:bold.','Ctrl+Alt+F9'],
    ['monaco:actions.find:','Ctrl+Alt+F7'],['native.reload','Ctrl+Alt+F6']]
  const rendered=()=>page.eval(prefixes=>prefixes.map(prefix=>[...document.querySelectorAll('[data-command]')]
    .find(row=>row.dataset.command.startsWith(prefix)).querySelector('[data-key-display]')?.getAttribute('data-key-display')),changes.map(([id])=>id))
  const originals=await rendered()
  for(const [id,chord] of changes)await changeKey(page,id,chord)
  assert.deepEqual(await rendered(),changes.map(([,key])=>key))
  async function exercise(markdownKey,modeKey,findKey,unused){
    await activity(page)
    await openFile(page,'nota.md')
    await waitFor(page,()=>document.querySelector('.md-document'))
    await waitFor(page,()=>document.querySelector(".md-document")?.textContent==="abcdef")
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
    await page.eval(()=>document.querySelector('.md-document').focus())
    await page.selectAll()
    const bold=()=>page.eval(()=>!!document.querySelector('.md-document strong'))
    const initial=await bold()
    if(unused){
      await page.chord('Ctrl+Alt+F9')
      assert.equal(await bold(),initial)
    }
    await waitFor(page,()=>document.activeElement.matches('.md-document')&&getSelection().toString()==='abcdef')
    await page.chord(markdownKey)
    await waitFor(page,expected=>!!document.querySelector(".md-document strong")===expected,!initial)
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
  await waitFor(page,()=>document.querySelector('dialog[open] .primary'))
  await page.eval(()=>document.querySelector('dialog[open] .primary').click())
  await waitFor(page,()=>document.querySelector('[data-reset-keys][aria-busy=false]')?.disabled)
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
    `stty -icanon -echo -isig; printf 'READY%s\\n' raw; dd bs=1 count=4 of='${file}' 2>/dev/null; stty sane; printf 'DONE%s\\n' raw\r`
  await page.eval(async (target,input)=>{
    const send=(action,payload)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload})
    const {terminals}=await send('terminal.list',{})
    await send('terminal.write',{id:terminals[0].id,input})
  },page.scope,line)
  await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('READYraw'))
  await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
  for(const combo of ['Ctrl+W','Ctrl+R','Ctrl+B','Ctrl+C'])await page.chord(combo)
  if(process.platform==='win32')await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('DONEraw'))
  assert.deepEqual([...(await readFile(file))],[23,18,2,3])
  await page.chord('Ctrl+Alt+B')
  assert.deepEqual(await page.eval(()=>[document.querySelector('.sidebar-panel').hidden,document.querySelector('#workspace-explorer').hidden]),[false,false])
  await page.chord('Ctrl+Alt+F8')
  await waitFor(page,()=>!document.querySelector('.xterm') && document.querySelector('.composer-field textarea'))
})

test('KEYS-07 barras laterais alternam sem perder o foco e viram painéis sobrepostos em janelas estreitas',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea') && document.querySelector('#workspace-explorer'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  const widths=()=>page.eval(()=>['#workspace-navigation','#workspace-main','#workspace-explorer'].map(s=>document.querySelector(s).getBoundingClientRect().width))
  const [left,main,right]=await widths()
  await page.chord('Mod+B')
  assert.deepEqual(await widths(),[48,main+left-48,right])
  await page.chord('Mod+Alt+B')
  assert.deepEqual(await widths(),[48,main+left+right-48+4,0])
  await page.chord('Mod+B')
  await page.chord('Mod+Alt+B')
  assert.deepEqual(await widths(),[left,main,right])
  assert.ok(await page.eval(()=>document.activeElement.matches('.composer-field textarea')))
  await page.chord('Mod+B')
  await activity(page)
  assert.deepEqual(await widths(),[left,main,right])
  await page.resize([700,480])
  await waitFor(page,()=>document.querySelector('.shell[data-nav-collapsed]'))
  for(const [key,panel] of [['Mod+B','#workspace-navigation'],['Mod+Alt+B','#workspace-explorer']]){
    await page.chord(key)
    await waitFor(page,selector=>document.querySelector(selector).contains(document.activeElement),panel)
    await page.chord(key)
    await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  }
})

test('KEYS-08 as barras aceitam novos atalhos e o Markdown mantém o negrito',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'],{'nota.md':'abcdef\n'})
  await shortcuts(page)
  await changeKey(page,'app.toggleNavigation','Ctrl+Alt+F8')
  await changeKey(page,'app.toggleExplorer','Ctrl+Alt+F9')
  await activity(page)
  const hidden=()=>page.eval(()=>[document.querySelector('.sidebar-panel').hidden,document.querySelector('#workspace-explorer').hidden])
  await page.chord('Mod+B')
  await page.chord('Mod+Alt+B')
  assert.deepEqual(await hidden(),[false,false])
  await page.chord('Ctrl+Alt+F8')
  await page.chord('Ctrl+Alt+F9')
  assert.deepEqual(await hidden(),[true,true])
  await shortcuts(page)
  await changeKey(page,'app.toggleNavigation','Mod+B')
  await changeKey(page,'app.toggleExplorer','Mod+Alt+B')
  await activity(page)
  await openFile(page,'nota.md')
  await waitFor(page,()=>document.querySelector('.md-document'))
  await page.eval(()=>document.querySelector('.md-document').focus())
  await page.selectAll()
  await page.chord('Mod+B')
  await waitFor(page,()=>document.querySelector('.md-document strong')?.textContent==='abcdef')
  assert.deepEqual(await hidden(),[false,false])
  await page.chord('Mod+Alt+B')
  assert.deepEqual(await hidden(),[false,true])
})

test('KEYS-09 o editor distingue Ctrl+B da segunda tecla de Ctrl+K Ctrl+B',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'],{'nota.txt':'linha de código\n'})
  await openFile(page,'nota.txt')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor [role=textbox]'))
  await editFocus(page)
  await page.chord('Mod+K')
  await page.chord('Mod+B')
  await waitFor(page,()=>document.querySelector('.monaco-editor .selection-anchor'))
  assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),false)
  await page.chord('Mod+B')
  await waitFor(page,()=>document.querySelector('.sidebar-panel').hidden)
  assert.ok(await page.eval(()=>document.activeElement.closest('.monaco-editor')!==null))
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
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Editor de código/)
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
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Mostrar trechos');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.turn-fold'))
  await page.eval(()=>document.querySelector('.turn-fold[aria-expanded=false]')?.click())
  await waitFor(page,()=>document.querySelector('.tool-toggle'))
  await page.eval(()=>document.querySelector('.tool-toggle').click())
  for(const mode of ['split','unified'])await verifyPatch(mode,'depois'+'ab'.repeat(1800),true)
})

test('VSC-06 AC-02 Keyboard rules',async t=>{
 const page=await desktop(t)
 await seedProjects(page,['Api'],{'exemplo.md':'abcdef'})
 await openFile(page,'exemplo.md')
 await waitFor(page,()=>document.querySelector('.md-document'))
 await page.eval(()=>document.querySelector('.md-document').focus())
 await page.selectAll();await page.chord('Mod+B')
 await waitFor(page,()=>document.querySelector('.md-document strong')?.textContent==='abcdef')
 assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),false)
 await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').focus())
 await page.chord('Mod+B')
 await waitFor(page,()=>document.querySelector('.sidebar-panel').hidden)
 assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),true)
})
for(const ac of ['08','09','10','11','12'])test('VSC-06 AC-'+ac+' Keyboard rules',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const selector='[data-command="app.toggleNavigation"]'
 if(ac==='12'){
  await changeKey(page,'app.toggleNavigation','Ctrl+B',false)
  assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),false)
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+B')
  await page.chord('Ctrl+R')
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+R')
  assert.equal(await page.eval(()=>!!document.querySelector('[data-shortcut-editor]')),true)
  return
 }
 await page.eval(s=>document.querySelector(s+' .shortcut-actions').click(),selector)
 await waitFor(page,()=>document.querySelector('.menu:popover-open [data-diagnose]'))
 if(ac==='11'){
  await page.eval(()=>document.querySelector('[data-command="app.toggleNavigation"] [data-diagnose]').click())
  const report=await page.eval(()=>document.querySelector('[data-diagnostic]').textContent)
  await new Promise(resolve=>setTimeout(resolve,300))
  if(process.env.MIRAI_EVIDENCE)await page.capture(join(process.env.MIRAI_EVIDENCE,'06-diagnostico.png'))
  assert.match(report,/Alternar barra lateral esquerda · Janela da atividade · Ctrl\+B.*workbench\.action\.toggleSidebarVisibility/i)
  assert.match(report,/Vencedor:/)
  assert.match(report,/mirai\.scope\.app = (true|false)/)
  return
 }
 const file=join(page.dir,'electron','keybindings.json')
 const op=ac==='08'?'primary':ac==='09'?'disable':'remove'
 await page.eval((s,a)=>document.querySelector(s+' [data-rule-action="'+a+'"]').click(),selector,op)
 await waitFor(page,()=>document.querySelector('[data-saved-rule]'))
 const keys=JSON.parse(await readFile(file,'utf8'))
 if(ac==='08')assert.deepEqual(keys,[])
 else assert.ok(keys.some(r=>r.command==='-workbench.action.toggleSidebarVisibility'))
 await page.reload();await shortcuts(page)
 const result=await page.eval(s=>document.querySelector(s+' [data-key-display]')?.getAttribute('data-key-display')||'—',selector)
 assert.equal(result,ac==='10'?'—':'Ctrl+B')
 if(ac==='09'){
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-shortcut-state=disabled]'),selector))
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  await page.eval(()=>document.querySelector('.preference-transfer summary').click())
  await page.eval(()=>document.querySelector('[data-export-preview=keys]').click())
  await waitFor(page,()=>document.querySelector('a[download="keybindings.json"]'))
  const exported=await page.eval(()=>JSON.parse(decodeURIComponent(document.querySelector('a[download="keybindings.json"]').href.split(',')[1])))
  assert.equal(exported.some(rule=>rule.command==='workbench.action.toggleSidebarVisibility'),false)
 }
 if(ac==='10'){
  assert.ok(keys.some(rule=>rule.command==='-workbench.action.toggleSidebarVisibility'&&rule.key===''))
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-shortcut-state=unassigned]'),selector))
 }
})

test('COMMAND-CATALOG includes Mirai Monaco TipTap and Electron actions',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 await waitFor(page,()=>document.querySelector('[data-command^="monaco:"]'))
 const ids=await page.eval(()=>[...document.querySelectorAll('[data-command]')].map(row=>row.dataset.command))
 assert.ok(ids.includes('app.tabNext'))
 assert.ok(ids.some(id=>id.startsWith('monaco:')))
 assert.ok(ids.some(id=>id.startsWith('markdown:')))
 assert.ok(ids.some(id=>id.startsWith('native.')))
})

test('SET contextual dispatch and diagnostic',async t=>{
 const page=await desktop(t)
 await seedProjects(page,['Api'],{'context.md':'abcdef'})
 await openFile(page,'context.md')
 await waitFor(page,()=>document.querySelector('.md-document'))
 const path=join(page.dir,'electron','keybindings.json')
 await writeFile(path,JSON.stringify([
   {key:'ctrl+b',command:'workbench.action.toggleSidebarVisibility'},
   {key:'ctrl+b',command:'mirai.markdown.bold',when:'mirai.markdownFocus && !editorReadonly'}
 ]))
 await page.eval(()=>document.querySelector('.md-document').focus())
 await page.selectAll()
 await page.chord('Ctrl+B')
 await waitFor(page,()=>document.querySelector('.md-document strong')?.textContent==='abcdef')
 assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),false)
 const rules=JSON.parse(await readFile(path,'utf8')).reverse()
 await page.eval(()=>{window.__keysObserved=false;window.addEventListener('mirai-keys',()=>{window.__keysObserved=true},{once:true})})
 await writeFile(path,JSON.stringify(rules))
 await waitFor(page,()=>window.__keysObserved)
 await page.eval(()=>document.querySelector('.md-document').focus())
 await page.chord('Ctrl+B')
 await waitFor(page,()=>document.querySelector('.sidebar-panel').hidden)
 assert.equal(await page.eval(()=>document.querySelector('.md-document strong')?.textContent),'abcdef')
})
for(const ac of ['05','06'])test('VSC-06 AC-'+ac+' Keyboard rules in Electron',async t=>{
 const page=await desktop(t)
 await seedProjects(page,['Api'],{'sequence.txt':'abcdef'})
 await openFile(page,'sequence.txt')
 await waitFor(page,()=>document.querySelector('.monaco-editor [role=textbox]'))
 const path=join(page.dir,'electron','keybindings.json')
 await writeFile(path,JSON.stringify([
  {key:'f7',command:'workbench.action.toggleSidebarVisibility'},
  {key:'f7 f8',command:'cursorMove',when:'editorTextFocus',args:{to:'right',by:'character',value:3}}
 ]))
 await waitFor(page,()=>Object.values(JSON.parse(localStorage.getItem('mirai.shortcuts.v1')??'{}')).includes('F7 F8'))
 await editFocus(page)
 await page.chord('Ctrl+Home')
 await page.chord('F7')
 assert.equal(await page.eval(()=>document.querySelector('.sidebar-panel').hidden),false)
 await page.chord('F8')
 await page.type('X')
 await waitFor(page,()=>document.querySelector('.view-line')?.textContent.includes('abcXdef'))
})
test('SET commands across editor and native menu',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const native='native.reload'
 await changeKey(page,native,'Ctrl+Alt+F6',false)
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+Alt+F6')
 await page.key('Escape')
 await changeKey(page,native,'Ctrl+Alt+F6')
 assert.equal((await page.menuShortcuts()).find(row=>row.role==='reload').accelerator,'Ctrl+Alt+F6')
})

test('RULE-PRESENTATION persists primary and disabled metadata in the profile',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command="app.toggleNavigation"]'
 await page.eval(row=>document.querySelector(row+' .shortcut-actions').click(),row)
 await page.eval(row=>document.querySelector(row+' [data-rule-action=primary]').click(),row)
 await waitFor(page,()=>document.querySelector('[data-saved-rule]'))
 const settings=JSON.parse(await readFile(join(page.dir,'electron','settings.json'),'utf8'))
 assert.ok(settings['mirai.keybindingsPresentation']['workbench.action.toggleSidebarVisibility'].primary)
 await page.reload()
 await shortcuts(page)
 assert.match(await page.eval(row=>document.querySelector(row).textContent,row),/Ctrl\+B/)
})

test('SET shortcut categories combined filters and search',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 assert.ok(await page.eval(()=>!!document.querySelector('[data-shortcut-category=navigation]')))
 await page.eval(()=>document.querySelector('.shortcut-filters summary').click())
 await page.eval(()=>{document.querySelector('[data-category-filter=navigation]').click();document.querySelector('[data-category-filter=files]').click()})
 await page.eval(()=>{const field=document.querySelector('[data-filter-origin]');field.value='mirai';field.dispatchEvent(new Event('change',{bubbles:true}))})
 assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-shortcut-category]')].map(item=>item.dataset.shortcutCategory)),['navigation','files'])
 await page.eval(()=>document.querySelector('[data-capture-search]').click())
 await waitFor(page,()=>document.activeElement?.hasAttribute('data-key-capture'))
 await page.chord('Ctrl+B')
 await waitFor(page,()=>document.querySelector('[name=command-search]').value==='Ctrl+B')
 assert.ok(await page.eval(()=>!!document.querySelector('[data-command="app.toggleNavigation"]')))
})
test('SET shortcut group state and execution independence',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 await page.eval(()=>document.querySelector('[data-shortcut-category=files] summary').click())
 await waitFor(page,()=>document.querySelector('[data-shortcut-category=files]').open)
 await page.reload();await shortcuts(page)
 assert.equal(await page.eval(()=>document.querySelector('[data-shortcut-category=files]').open),true)
})
test('SET shortcut rows and persistent indicators',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command-id="workbench.action.nextEditor"]'
 assert.equal(await page.eval(row=>document.querySelectorAll(row).length,row),1)
 assert.equal(await page.eval(row=>document.querySelectorAll(row+' [data-assignment-id]').length,row),2)
 assert.equal(await page.eval(row=>document.querySelectorAll(row+' [data-primary]').length,row),1)
 assert.ok(await page.eval(row=>document.querySelectorAll(row+' kbd').length>2,row))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-command="terminal.input"] [title="Somente leitura"]')))
})

test('SET assignment disable removal undo and restore',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command="app.toggleNavigation"]'
 const operate=async op=>{
  await page.eval(row=>document.querySelector(row+' .shortcut-actions').click(),row)
  await page.eval((row,op)=>document.querySelector(row+' [data-rule-action="'+op+'"]').click(),row,op)
 }
 await operate('disable')
 await waitFor(page,row=>document.querySelector(row+' [data-shortcut-state="disabled"]'),row)
 const rival='[data-command="app.toggleExplorer"]'
 await page.eval(rival=>document.querySelector(rival+' [data-add-shortcut]').click(),rival)
 await page.chord('Ctrl+B');await page.chord('Enter')
 await waitFor(page,rival=>[...document.querySelectorAll(rival+' [data-key-display]')].some(chip=>chip.dataset.keyDisplay==='Ctrl+B'),rival)
 await operate('enable')
 await waitFor(page,()=>document.querySelector('[data-reassign-restore]'))
 await page.eval(()=>document.querySelector('dialog[open] .dialog-actions button:not(.primary)').click())
 assert.ok(await page.eval(row=>!!document.querySelector(row+' [data-assignment-disabled]'),row))
 await operate('enable')
 await waitFor(page,()=>document.querySelector('[data-reassign-restore]'))
 await page.eval(()=>document.querySelector('[data-reassign-restore]').click())
 await waitFor(page,row=>!document.querySelector(row+' [data-shortcut-state="disabled"]'),row)
 assert.deepEqual(await page.eval(rival=>[...document.querySelectorAll(rival+' [data-key-display]')].map(chip=>chip.dataset.keyDisplay),rival),['Ctrl+Alt+B'])
 await operate('remove')
 await waitFor(page,row=>document.querySelector(row+' [data-shortcut-state="unassigned"]'),row)
 await page.eval(()=>document.querySelector('[data-undo-shortcut]').click())
 await waitFor(page,row=>!document.querySelector(row+' [data-shortcut-state="unassigned"]'),row)
 await operate('remove')
 await waitFor(page,row=>document.querySelector(row+' [data-shortcut-state="unassigned"]'),row)
 await page.eval(row=>document.querySelector(row+' [data-restore-command]').click(),row)
 await waitFor(page,row=>document.querySelector(row+' [data-assignment-id]'),row)
})
test('SET primary reorder and persistence',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command-id="workbench.action.nextEditor"]'
 const before=await page.eval(row=>[...document.querySelectorAll(row+' [data-assignment-id]')].map(item=>item.dataset.assignmentId),row)
 await page.eval(row=>document.querySelectorAll(row+' .shortcut-drag')[1].focus(),row)
 await page.chord('Alt+ArrowUp')
 await waitFor(page,(row,before)=>document.querySelector(row+' [data-assignment-id]').dataset.assignmentId===before[1],row,before)
 await page.eval(row=>document.querySelector(row+' .shortcut-actions').click(),row)
 await page.eval(row=>document.querySelector(row+' [data-rule-action=primary]').click(),row)
 await waitFor(page,row=>document.querySelector(row+' [data-assignment-id] [data-primary]'),row)
 assert.deepEqual(JSON.parse(await readFile(join(page.dir,'electron','keybindings.json'),'utf8')),[])
 await page.reload();await shortcuts(page)
 assert.deepEqual(await page.eval(row=>[...document.querySelectorAll(row+' [data-assignment-id]')].map(item=>item.dataset.assignmentId),row),before.slice().reverse())
})

test('SET inline capture keys chords and drafts',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command="app.toggleNavigation"]'
 await page.eval(row=>document.querySelector(row+' .shortcut-chip').click(),row)
 await waitFor(page,()=>document.activeElement?.hasAttribute('data-key-capture'))
 assert.equal(await page.eval(()=>!!document.querySelector('[data-shortcut-editor]')),true)
 assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
 if(process.env.MIRAI_EVIDENCE)await page.capture(join(process.env.MIRAI_EVIDENCE,'shortcut-inline.png'))
 await page.chord('F7')
 await page.eval(()=>document.querySelector('[data-add-sequence]').click())
 await page.chord('F8')
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'F7 F8')
 await page.eval(()=>document.querySelector('[data-special-key]').click())
 await page.chord('Tab')
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Tab')
 await page.chord('Escape')
 await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
 assert.equal(await page.eval(()=>document.activeElement?.classList.contains('shortcut-chip')),true)
 await page.eval(row=>document.querySelector(row+' [data-add-shortcut]').click(),row)
 await page.chord('F7')
 await page.chord('Enter')
 await waitFor(page,row=>document.querySelectorAll(row+' [data-assignment-id]').length===2,row)
 await page.eval(row=>[...document.querySelectorAll(row+' [data-assignment-id]')].find(item=>item.querySelector('[data-key-display]').dataset.keyDisplay==='F7').querySelector('.shortcut-actions').click(),row)
 await page.eval(row=>document.querySelector(row+' [data-rule-action=duplicate]').click(),row)
 await waitFor(page,()=>document.querySelector('[data-shortcut-editor]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
 await page.chord('F8')
 await page.eval(()=>document.querySelector('[data-apply-key]').click())
 await waitFor(page,row=>document.querySelectorAll(row+' [data-assignment-id]').length===3,row)
 await page.reload();await shortcuts(page)
 assert.equal(await page.eval(row=>document.querySelectorAll(row+' [data-assignment-id]').length,row),3)
})
test('SET inline save cancel undo and failure',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command="app.toggleNavigation"]'
 await page.eval(row=>document.querySelector(row+' .shortcut-chip').click(),row)
 assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
 await page.chord('F7')
 await page.eval(()=>document.querySelector('.shortcut-count').click())
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'F7')
 await writeFile(join(page.dir,'fail-preference-save'),'')
 await page.eval(()=>document.querySelector('[data-apply-key]').click())
 await waitFor(page,()=>document.querySelector('[data-shortcut-editor] [role=alert]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'F7')
 await (await import('node:fs/promises')).rm(join(page.dir,'fail-preference-save'))
 await page.eval(()=>document.querySelector('[data-apply-key]').click())
 await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
 await page.eval(()=>document.querySelector('[data-undo-shortcut]').click())
 await waitFor(page,row=>document.querySelector(row+' [data-key-display]').dataset.keyDisplay==='Ctrl+B',row)
})
test('SET conditions conflict validation and reassignment',async t=>{
 const page=await desktop(t)
 await shortcuts(page)
 const row='[data-command="app.toggleNavigation"]'
 await page.eval(row=>document.querySelector(row+' .shortcut-chip').click(),row)
 await page.eval(()=>document.querySelector('[data-advanced-when]').click())
 await page.eval(()=>{const input=document.querySelector('[data-when-expression]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'editorTextFocus && (');input.dispatchEvent(new Event('input',{bubbles:true}))})
 assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
 await page.eval(()=>{const input=document.querySelector('[data-when-expression]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'mirai.scope.app');input.dispatchEvent(new Event('input',{bubbles:true}))})
 await page.eval(()=>document.querySelector('[data-key-capture]').focus())
 await page.chord('Ctrl+Alt+B')
 await waitFor(page,()=>document.querySelector('[data-reassign]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
 await page.eval(()=>document.querySelector('[data-reassign]').click())
 await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
 assert.equal(await page.eval(row=>document.querySelector(row+' [data-key-display]').dataset.keyDisplay,row),'Ctrl+Alt+B')
})

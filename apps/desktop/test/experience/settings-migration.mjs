import assert from 'node:assert/strict'
import { readFile, rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { evidence, setControl, settingsPage, themeClick } from './shared.mjs'

for(const ac of ['01','03','04','06','07'])test('VSC-03 AC-'+ac+' Concurrent edits',async t=>{
 const page=await settingsPage(t)
 await writeFile(page.settings,'{"editor.fontSize":18}')
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
 if(ac==='01'){
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'18')
  await page.secondWindow()
  const second={eval:page.secondEval,evaluate:page.secondEvaluate}
  await waitFor(second,()=>document.querySelector('.rail-settings'))
  await second.eval(()=>document.querySelector('.rail-settings').click())
  await second.eval(()=>document.querySelector('[data-settings-page=preferences]').click())
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='18')
  await writeFile(page.settings,'{"editor.fontSize":21}')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='21')
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='21')
  await setControl(page,'editor.fontSize','23')
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='23')
  const keys=join(page.dir,'electron','keybindings.json')
  const rules='[{"key":"f7","command":"mirai.app.toggleNavigation"}]'
  await writeFile(keys,rules)
  await page.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  await second.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  for(const host of [page,second])await waitFor(host,()=>document.querySelector('[data-command="app.toggleNavigation"]')?.textContent.includes('F7'))
  await page.eval(async rules=>{await window.mirai.savePreferenceFile('keys',rules,rules.replace('f7','f8'))},rules)
  for(const host of [page,second])await waitFor(host,()=>document.querySelector('[data-command="app.toggleNavigation"]')?.textContent.includes('F8'))
  await evidence(page,'04-editor')
 }else if(ac==='03'||ac==='04'){
  await page.eval(()=>window.mirai.savePreferenceFile('settings','{"editor.fontSize":18}','{"editor.fontSize":20}'))
  const r=await page.eval(()=>window.mirai.savePreferenceFile('settings','{"editor.fontSize":18}','{"editor.fontSize":22}'))
  assert.deepEqual(r.conflicts,['editor.fontSize'])
  assert.equal(JSON.parse(r.text)['editor.fontSize'],20)
  await writeFile(page.settings,'{"editor.fontSize":18,"terminal.integrated.fontSize":13}')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  await page.eval(()=>document.querySelector('[data-json=settings]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
  await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]')?.focus())
  await page.selectAll()
  await page.chord('Backspace')
  await page.type('{"editor.fontSize":22,"terminal.integrated.fontSize":16}')
  await writeFile(page.settings,'{"editor.fontSize":20,"terminal.integrated.fontSize":15}')
  await page.eval(()=>document.querySelector('.settings-file .primary').click())
  await waitFor(page,()=>document.querySelector('input[name="editor.fontSize"][type=radio]'))
  assert.match(await page.eval(()=>[...document.querySelectorAll('.field-group[role=alert] fieldset')][0].textContent),/18.*22.*20/)
  assert.match(await page.eval(()=>[...document.querySelectorAll('.field-group[role=alert] fieldset')][1].textContent),/13.*16.*15/)
  if(ac==='04'){
   await page.eval(()=>{document.querySelector('input[name="editor.fontSize"]').click();[...document.querySelectorAll('input[name="terminal.integrated.fontSize"]')][1].click();document.querySelector('.field-group[role=alert] > button').click()})
   await waitFor(page,()=>!document.querySelector('input[name="editor.fontSize"][type=radio]'))
   assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8')),{"editor.fontSize":22,"terminal.integrated.fontSize":15})

   assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],22)
   await themeClick(page,'[data-close-json]')
   const keys=join(page.dir,'electron','keybindings.json')
   const first={key:'f7',command:'workbench.action.nextEditor'},second={key:'f8',command:'workbench.action.previousEditor',custom:true}
   const base='[\n '+JSON.stringify(first)+',\n // preserved\n '+JSON.stringify(second)+'\n]'
   await writeFile(keys,base)
   await themeClick(page,'[data-settings-page=shortcuts]')
   await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.nextEditor"] [data-key-display="F7"]'))
   await themeClick(page,'[data-settings-page=advanced]')
   await themeClick(page,'[data-json=keys]')
   await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.selectAll();await page.chord('Backspace');await page.type('[]')
   await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.trim()==='[]')
   const updated={...second,key:'f9'}
   await writeFile(keys,base.replace('"f8"','"f9"'))
   await themeClick(page,'.settings-file .primary')
   await waitFor(page,()=>document.querySelector('input[name="rules:1:2"]'))
   assert.equal(await page.eval(()=>document.querySelectorAll('.field-group[role=alert] fieldset').length),1)
   assert.match(await page.eval(()=>document.querySelector('.field-group[role=alert] fieldset').textContent),/f8.*f9/)
   await themeClick(page,'[data-settings-page=shortcuts]')
   assert.equal(await page.eval(()=>!!document.querySelector('.field-group[role=alert]')),false)
   await themeClick(page,'.shortcut-filter-trigger')
   await waitFor(page,()=>document.querySelector('[data-filter-state]'))
   await page.eval(()=>{const filter=document.querySelector('[data-filter-state]');filter.value='conflict';filter.dispatchEvent(new Event('change',{bubbles:true}))})
   await themeClick(page,'[data-close-shortcut-filters]')
   await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.previousEditor"] [data-shortcut-state=conflict]'))
   assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-command-id]')].map(row=>row.dataset.commandId)),['workbench.action.previousEditor'])
   await themeClick(page,'[data-settings-page=advanced]')
   await waitFor(page,()=>document.querySelector('input[name="rules:1:2"]'))
   await page.eval(()=>{document.querySelectorAll('input[name="rules:1:2"]')[1].click();document.querySelector('.field-group[role=alert] > button').click()})
   await waitFor(page,()=>!document.querySelector('input[name="rules:1:2"]'))
   const result=await readFile(keys,'utf8')
   assert.match(result,/preserved/)
   assert.deepEqual(JSON.parse(result.replace(/\/\/[^\n]*/g,'')),[updated])
  }
 }else{
  await writeFile(page.settings,'{\n "editor.fontSize": }')
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'18')
  await themeClick(page,'[data-settings-page=advanced]')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('2:'))
  assert.match(await page.eval(()=>document.querySelector('.settings-detail [role=alert]').textContent),/2:\d+/)
  if(ac==='07'){
   // An invalid external edit must not be overwritten while the error is shown.
   assert.equal(await readFile(page.settings,'utf8'),'{\n "editor.fontSize": }')
   await writeFile(page.settings,'{"editor.fontSize":23}')
   await waitFor(page,()=>!document.querySelector('.settings-detail [role=alert]'))
   await themeClick(page,'[data-settings-page=preferences]')
   await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='23')
  }
 }
})
for(const ac of ['01','02','03','04','05','06','07','08','11','12'])test('VSC-05 AC-'+ac+' Settings and migration',async t=>{
 const page=await settingsPage(t)
 if(ac==='01'||ac==='02'){
  // Wait for the current renderer to finish discovering its command catalog before
  // simulating an old profile. Otherwise asynchronous catalog updates can replace
  // the legacy localStorage values before the next renderer reads them.
  await themeClick(page,'[data-settings-page=shortcuts]')
  await waitFor(page,()=>document.querySelector('[data-command="app.toggleNavigation"]'))
  await themeClick(page,'[data-settings-page=preferences]')
  const keys=join(page.dir,'electron','keybindings.json')
  await removeFile(keys);await removeFile(page.settings)
  await themeClick(page,'[data-settings-page=advanced]')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('Missing profile document'))
  await page.eval(()=>{localStorage.setItem('mirai.shortcuts.v1',JSON.stringify({'app.tabNext':'Alt+A','app.tabNextNeighbor':'Alt+B'}));localStorage.setItem('mirai.sessionDefaults.v1','{"archiveDays":26,"provider":"codex","accessMode":"ask-for-approval","toolCalls":"expanded"}');localStorage.setItem('mirai.locale.v1','en');localStorage.setItem('mirai.appearance','{"preset":"light","colors":{"accent":"#123456"}}')})
  await page.reload()
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  const first=await readFile(keys,'utf8')
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.key),['Alt+A','Alt+B'])
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.command),['workbench.action.nextEditor','workbench.action.nextEditor'])
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.when),['mirai.scope.app || terminalFocus','mirai.scope.app'])
  assert.deepEqual(JSON.parse(first).filter(x=>x.command.startsWith('-')).map(x=>x.when),['mirai.scope.app || terminalFocus','mirai.scope.app'])
  const migrated=JSON.parse(await readFile(page.settings,'utf8'))
  assert.equal(migrated['mirai.sessions.archiveDays'],26)
  assert.equal(migrated['mirai.sessions.defaultAgent'],'codex')
  assert.equal(migrated['mirai.sessions.accessMode'],'ask-for-approval')
  assert.equal(migrated['mirai.sessions.toolCalls'],'expanded')
  assert.equal(migrated['mirai.locale'],'en')
  assert.equal(migrated['workbench.colorTheme'],'light')
  assert.deepEqual(migrated['mirai.colors'],{accent:'#123456'})
  const changedSettings=JSON.stringify({...migrated,'editor.fontSize':17})
  const changedKeys=ac==='02'?first.replace('Alt+A','Alt+C'):first
  if(ac==='02'){await writeFile(page.settings,changedSettings);await writeFile(keys,changedKeys)}
  await page.reload();await waitFor(page,()=>document.querySelector('.rail-settings'))
  assert.equal(await readFile(keys,'utf8'),changedKeys)
  if(ac==='02')assert.equal(await readFile(page.settings,'utf8'),changedSettings)
 }else if(ac==='04'){
  await setControl(page,'terminal.integrated.fontSize','19')
  await setControl(page,'terminal.integrated.fontFamily','monospace')
  await waitFor(page,()=>document.getElementById('terminal.integrated.fontSize')?.value==='19')
  await page.eval(()=>document.querySelector('.activity-rail button[title^="Atividades"]').click())
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontSize),'19px')
  assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontFamily),/monospace/)
  await writeFile(page.settings,'{"terminal.integrated.fontSize":21,"terminal.integrated.fontFamily":"Courier New"}')
  await waitFor(page,()=>getComputedStyle(document.querySelector('.xterm-rows')).fontSize==='21px')
  assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontFamily),/Courier New/)

 }else if(ac==='03'||ac==='05'){
  await setControl(page,'editor.fontSize','18')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
  if(ac==='03'){
   await setControl(page,'editor.fontFamily','Courier New')
   for(const [id,value] of [['editor.fontLigatures','true'],['editor.wordWrap','on'],['editor.minimap.enabled','false']]){
    await page.eval((id,value)=>{const control=document.getElementById(id);control.value=value;control.dispatchEvent(new Event('change',{bubbles:true}))},id,value)
    await waitFor(page,(id,value)=>document.getElementById(id)?.value===value,id,value)
   }
  }
  await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  await evidence(page,'advanced')
  await page.eval(()=>document.querySelector('[data-json=settings]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontSize),'18px')
  if(ac==='03'){
   await waitFor(page,()=>document.querySelector('.code-editor')?.dataset.wrap==='true')
   assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFamily),/Courier New/)
   assert.equal(await page.eval(()=>document.querySelector('.minimap').getBoundingClientRect().width),0)
   const features=await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFeatureSettings)
   await writeFile(page.settings,'{"editor.fontSize":20,"editor.fontFamily":"monospace","editor.fontLigatures":false,"editor.wordWrap":"off","editor.minimap.enabled":true}')
   await waitFor(page,()=>getComputedStyle(document.querySelector('.view-lines')).fontSize==='20px'&&document.querySelector('.code-editor')?.dataset.wrap==='false')
   assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFamily),/monospace/)
   assert.notEqual(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFeatureSettings),features)
   assert.ok(await page.eval(()=>document.querySelector('.minimap').getBoundingClientRect().width>0))
  }else{
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible'))
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/editor\.fontSize/)
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/number/)
   await page.chord('Escape')
  }

  await waitFor(page,()=>[...document.querySelectorAll('.settings-code .view-line')].some(line=>line.textContent.includes('editor.fontSize')&&line.getBoundingClientRect().height>0))
  assert.ok(await page.eval(()=>document.querySelector('.settings-code .monaco-editor').clientHeight>=180))
  await evidence(page,'04-jsonc')
  await page.eval(()=>document.querySelector('[data-close-json]').click())
  await page.eval(()=>document.querySelector('[data-json=keys]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor'))
  await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.includes('['))
  assert.ok(await page.eval(()=>document.querySelector('.settings-code .monaco-editor').clientHeight>=180))
  await evidence(page,'keybindings')
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail h3').textContent),'keybindings.json')
  if(ac==='05'){
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible'))
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/command|when|key/)
   await page.chord('Escape')
   await page.selectAll();await page.chord('Backspace');await page.type('[{"command": "workbench.action.toggleSidebarVisibility')
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible')?.textContent.includes('workbench.action.toggleSidebarVisibility'))
   await page.chord('Escape')
   await page.selectAll();await page.chord('Backspace');await page.type('[{"when": "mirai.scope.app')
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible')?.textContent.includes('mirai.scope.app'))
   await page.chord('Escape')
  }

 }else if(ac==='06'){
  assert.equal(await page.eval(()=>document.querySelectorAll(".preferences-panel input[type=search],.nav-group input[type=search]").length),1)
  assert.equal(await page.eval(()=>document.querySelectorAll(".preference-row").length),7)
  assert.ok(await page.eval(()=>!!document.getElementById("editor.fontSize")))
  await evidence(page,"editor-terminal")
 }else if(ac==='07'){
  await setControl(page,'editor.fontSize','18')
  await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
  for(const width of [1600,700]){
   await page.resize([width,840])
   await waitFor(page,()=> {
    const field=document.getElementById('editor.fontSize').getBoundingClientRect()
    const button=document.querySelector('[data-restore="editor.fontSize"]')
    const rect=button.getBoundingClientRect()
    return rect.left>field.right&&Math.abs(rect.top+rect.height/2-field.top-field.height/2)<2&&rect.right<=innerWidth
   })
   assert.ok(await page.eval(()=>document.querySelector('[data-restore] svg')&&!!document.querySelector('[data-restore]').getAttribute('aria-label')))
   assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.settings-detail').getBoundingClientRect()
    const content=document.querySelector('.preferences-panel').getBoundingClientRect()
    return content.width<=800 && Math.abs(content.left-panel.left-(panel.right-content.right))<1
   }))
   await evidence(page,'restore-'+width)
  }
  await page.eval(()=>document.querySelector('[data-restore="editor.fontSize"]').click())
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='13')
  assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],undefined)
 }else if(ac==='08'){
  await writeFile(page.settings,'{"editor.fontSize":"bad"}')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('editor.fontSize'))
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'13')
 }else if(ac==='11'){
  const before=await readFile(page.settings,'utf8')
  await assert.rejects(page.eval(text=>window.mirai.savePreferenceFile('settings',text,'{'),before))
  assert.equal(await readFile(page.settings,'utf8'),before)
  await writeFile(join(page.dir,'fail-preference-save'),'')
  await setControl(page,'editor.fontSize','19')
  await waitFor(page,()=>document.querySelector('.save-failure [role=alert],.save-failure'))
  assert.equal(await readFile(page.settings,'utf8'),before)
  await removeFile(join(page.dir,'fail-preference-save'))
  await page.eval(()=>document.querySelector('.save-failure button').click())
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='19')
  await t.waitFor(async()=>assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],19))
 }else{
  assert.equal(await page.eval(()=>document.querySelector('[id^="workbench."],[id^="mirai.sessions."]')),null)
  await page.eval(()=>document.querySelector('[data-settings-page=archive]').click())
  await setControl(page,'mirai.sessions.archiveDays','24')
  await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).archiveDays===24)
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  assert.equal(await page.eval(async()=>JSON.parse((await window.mirai.openPreferences('{}','[]')).settings)['mirai.sessions.archiveDays']),24)
  assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['mirai.sessions.archiveDays'],24)
 }
})
for(const ac of ['03','04','05','06','07'])test('VSC-01 AC-'+ac+' Import preview',async t=>{
 const page=await settingsPage(t)
 const base='{"editor.fontSize":18,"editor.wordWrap":"off"}'
 await writeFile(page.settings,base)
 await waitFor(page,()=>document.getElementById('editor.fontSize').value==='18')
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 const original='{"editor.fontSize":20,"editor.wordWrap":"on","editor.fontLigatures":true,"missing":1}'
 await page.eval(text=>{
  const input=document.querySelector('[data-import-file]')
  const data=new DataTransfer()
  data.items.add(new File([text],'settings.json'))
  input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}))
 },original)
 await waitFor(page,()=>document.querySelector('[data-import-item]'))
 const choices=()=>page.eval(()=>[...document.querySelectorAll('[data-import-item]')].map(i=>i.checked))
 assert.deepEqual(await choices(),[false,false,true,false])
 if(ac==='07'){
  const unsupported=await page.eval(()=>{
   const unknown=[...document.querySelectorAll('[data-import-item]')].at(-1)
   unknown.click()
   return [unknown.disabled,unknown.checked]
  })
  assert.deepEqual(unsupported,[true,false],'Uma chave desconhecida deve permanecer indisponível')
  assert.equal(await readFile(page.settings,'utf8'),base)
 }
 if(ac==='03'){
  await page.eval(()=>document.querySelector('[data-import-item]').click())
  assert.deepEqual(await choices(),[true,false,true,false])
  await evidence(page,'07-importacao')
 }
 if(ac==='06')await page.eval(()=>document.querySelector('[data-import-item]').click())
 if(ac==='04'){
  await page.eval(()=>document.querySelector('[data-replace-all]').click())
  assert.deepEqual(await choices(),[true,true,true,false])
  await page.eval(()=>document.querySelector('[data-keep-all]').click())
  assert.deepEqual(await choices(),[false,false,true,false])
 }
 await page.eval(()=>document.querySelector('[data-apply-import]').click())
 await waitFor(page,()=>document.querySelector('[data-undo-import]'))
 assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8')),{'editor.fontSize':ac==='03'||ac==='06'?20:18,'editor.wordWrap':'off','editor.fontLigatures':true})
 if(ac==='06'){
  await page.eval(()=>document.querySelector('[data-undo-import]').click())
  await waitFor(page,()=>!document.querySelector('[data-undo-import]'))
  assert.equal(await readFile(page.settings,'utf8'),base)
 }
 assert.equal(await page.eval(()=>document.querySelector('[data-import-file]').files[0].text()),original)
})
test('VSC-05 AC-10 Settings and migration',async t=>{
 const page=await settingsPage(t)
 assert.equal(await page.eval(()=>document.querySelector('[id^="workbench."],[id^="mirai.sessions."]')),null)
 await page.eval(()=>document.querySelector('[data-settings-page=archive]').click())
 await setControl(page,'mirai.sessions.archiveDays','33')
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).archiveDays===33)
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 assert.equal(await page.eval(async()=>JSON.parse((await window.mirai.openPreferences('{}','[]')).settings)['mirai.sessions.archiveDays']),33)
 await page.eval(()=>document.querySelector('.preference-transfer summary').click());await page.eval(()=>document.querySelector('[data-export-preview]').click());await waitFor(page,()=>document.querySelector('[data-omitted]'))
 assert.match(await page.eval(()=>document.querySelector('[data-omitted]').textContent),/mirai.sessions.archiveDays/)
 const keyfile=join(page.dir,'electron','keybindings.json')
 const rules=[{key:'f7',command:'workbench.action.nextEditor'},{key:'f8',command:'mirai.markdown.bold'},{key:'f9',command:'workbench.action.nextEditor',when:'mirai.markdownFocus'}]
 await writeFile(keyfile,JSON.stringify(rules))
 await themeClick(page,'[data-settings-page=shortcuts]')
 await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.nextEditor"] [data-key-display="F7"]'))
 await themeClick(page,'[data-settings-page=advanced]')
 await page.eval(()=>{const transfer=document.querySelector('.preference-transfer');if(!transfer.open)transfer.querySelector('summary').click()})
 await page.eval(()=>document.querySelector('[data-export-preview=keys]').click())
 await waitFor(page,()=>document.querySelector('a[download="keybindings.json"]'))
 const exported=await page.eval(()=>JSON.parse(decodeURIComponent(document.querySelector('a[download="keybindings.json"]').href.split(',')[1])))
 assert.deepEqual(exported,[rules[0]])
 assert.match(await page.eval(()=>document.querySelector('[data-omitted]').textContent),/mirai.markdown.bold/)
})
test('VSC-05 AC-13 Settings and migration',async t=>{
 const page=await settingsPage(t)
 await writeFile(page.settings,'{"workbench.colorCustomizations":{"editor.background":"#243423"}}')
 await waitFor(page,()=>document.documentElement.style.getPropertyValue('--canvas')==='#243423')
 assert.equal(await page.eval(()=>document.documentElement.style.getPropertyValue('--code')),'#243423')
})

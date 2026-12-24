import { themeIds } from '../appearance.mjs'
import { git } from '../git-explorer.mjs'
import { tabKey } from '@mirai/contracts'
import assert from 'node:assert/strict'
import { rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activityWithSessions, clickCenter, packActivityPage, packCommand, projectEnvironment, projectRepository, readTabs, reviewTheme, withStore } from './shared.mjs'

test('CTXMENT-UI jornada de menções na mesma atividade',async t=>{
  const page=await activityWithSessions(t,3)
  const {tabs}=await readTabs(page)
  const origin=tabs[0].target,peer=tabs[1].target,other=tabs[2].target
  await packCommand(page,'session.rename',peer,{title:'Revisão de código'})
  await packCommand(page,'session.rename',other,{title:'Revisao de codigo'})
  const terminal=await packCommand(page,'terminal.create',page.scope)
  await packCommand(page,'terminal.rename',page.scope,{id:terminal.id,name:'Terminal de análise'})
  const foreign=(await packCommand(page,'workspace.create',projectEnvironment(page),{title:'Fora',selection:[]})).target
  const foreignSession=(await packCommand(page,'session.create',foreign,{title:'Externa'})).target
  const foreignTerminal=await packCommand(page,'terminal.create',foreign)
  const path=await projectRepository(page,'Projeto revisão')
  await writeFile(join(path,'prova.txt'),'Projeto\n')
  git(path,'add','prova.txt')
  git(path,'commit','-qm','arquivo')
  git(path,'remote','add','origin',path)
  const project=await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await packCommand(page,'workspace.addProjects',page.scope,{selection:[{projectId:project.id,reference:'main'}]})
  await t.waitFor(async()=>assert.equal((await packCommand(page,'workspace.projects',page.scope)).projects[0]?.state,'Pronta'),{timeout:10000})
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  const textarea='.composer-field textarea', options='.composer-menu [role=option]'
  await page.eval(sel=>document.querySelector(sel).focus(),textarea)
  await page.type('@')
  await t.test('CTXMENT-MEN-01',async()=>{
    await waitFor(page,()=>['Projetos','Arquivos','Terminais','Sessões'].every(name=>[...document.querySelectorAll('.mention-group legend')].some(el=>el.textContent===name)))
    const names=await page.eval(()=>[...document.querySelectorAll('.mention-group [role=option] strong')].map(el=>el.textContent))
    assert.ok(names.some(name=>name.includes('prova.txt')))
    assert.ok(names.some(name=>name.includes('Projeto revisão')))
    assert.ok(names.some(name=>name.includes('Terminal de análise')))
    assert.ok(!names.some(name=>name.includes('Externa')))
  })
  await page.type('REVISAO')
  await t.test('CTXMENT-MEN-02',async()=>{
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent.includes('Revisão de código')))
  })
  await t.test('CTXMENT-MEN-03',async()=>{
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong small')].length>=2)
    const labels=await page.eval(()=>[...document.querySelectorAll('.composer-menu [role=option] strong small')].map(el=>({text:el.textContent,title:el.title})))
    assert.deepEqual(labels,[{text:' · 1',title:''},{text:' · 2',title:''}])
  })
  await page.eval(sel=>[...document.querySelectorAll(sel)].find(el=>el.querySelector('strong')?.textContent==='Revisão de código · 1')?.click(),options)
  await t.test('CTXMENT-MEN-04',async()=>{
    await waitFor(page,()=>document.querySelector('.composer-marks mark[data-resource=session]')?.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060','')==='@Revisão de código')
    assert.ok(!(await page.eval(sel=>document.querySelector(sel).value,textarea)).includes('"'))
  await packCommand(page,'session.rename',peer,{title:'Revisão atualizada'})
  await waitFor(page,()=>document.querySelector('.composer-marks mark[data-resource=session]')?.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060','')==='@Revisão atualizada')
  await page.type('@terminal')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Terminal de análise'))
  await page.key('Enter')
  await page.type('@projeto')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Projeto revisão'))
  await page.key('Enter')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-marks mark[data-resource]')].map(el=>el.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060',''))),['@Revisão atualizada','@Terminal de análise','@Projeto revisão'])
  })
  await t.test('CTXMENT-MEN-07 actual composer draft restore',async()=>{
    await clickCenter(page,'.nav-session[title="Revisao de codigo"]')
    await clickCenter(page,'.nav-session[title="Sessão 1"]')
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===3)
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-marks mark[data-resource]')].map(el=>el.dataset.resource)),['session','terminal','project'])
    await page.eval(sel=>{const el=document.querySelector(sel);el.focus();el.setSelectionRange(el.value.length,el.value.length)},textarea)
  })
  await t.test('CTXMENT-MEN-08 actual composer removal',async()=>{
    await page.type('@revisao')
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Revisao de codigo'))
    await page.eval(()=>[...document.querySelectorAll('.composer-menu [role=option]')].find(el=>el.querySelector('strong')?.textContent==='Revisao de codigo').click())
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===4)
    await page.eval(sel=>{const el=document.querySelector(sel);el.focus();const start=el.value.lastIndexOf('@');el.setSelectionRange(start,el.value.length)},textarea)
    await page.chord('Backspace')
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===3)
  })
  await page.key('Enter')
  await t.test('CTXMENT-MEN-05 actual persisted message',async()=>{
    await t.waitFor(async()=>withStore(page,store=>{
      const text=store.events(0).findLast(e=>e.kind==='chat.message'&&e.payload.role==='user')?.payload.text
      assert.ok(text?.includes('@session[id='+peer.sessionId+','))
      assert.ok(text?.includes('@terminal[id='+terminal.id+','))
      assert.ok(text?.includes('@project[id='+project.id+','))
      assert.ok(!text?.includes(other.sessionId))
    }))
  })
  await t.test('CTXMENT-MEN-09',async()=>{
    await waitFor(page,()=>document.querySelectorAll('.user-bubble .resource-mention').length===3)
    const values=await page.eval(()=>[...document.querySelectorAll('.user-bubble .resource-mention')].map(el=>el.textContent))
    assert.deepEqual(values,['@Revisão atualizada','@Terminal de análise','@Projeto revisão'])
  })
  await packCommand(page,'session.rename',peer,{title:'Revisão final'})
  await packCommand(page,'terminal.rename',page.scope,{id:terminal.id,name:'Análise final'})
  await withStore(page,store=>store.sql.prepare('UPDATE projects SET name=? WHERE id=?').run('Projeto final',project.id))
  await packCommand(page,'workspace.reorderProjects',page.scope,{projectIds:[project.id]})
  await t.test('CTXMENT-MEN-10',async()=>await waitFor(page,()=>document.querySelector('.resource-mention[data-resource=session]')?.textContent==='@Revisão final'&&document.querySelector('.resource-mention[data-resource=terminal]')?.textContent==='@Análise final'&&document.querySelector('.resource-mention[data-resource=project]')?.textContent==='@Projeto final'))
  await t.test('CTXMENT-MEN-12',async()=>{
    await clickCenter(page,'.resource-mention[data-resource=session]')
    await waitFor(page,()=>[...document.querySelectorAll('[role=tab][aria-selected=true]')].some(el=>el.textContent==='Revisão final'))
  })
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  await t.test('CTXMENT-MEN-13',async()=>{
    await waitFor(page,()=>!document.querySelector('.resource-mention[data-resource=terminal]')?.disabled&&!!document.querySelector('.resource-mention[data-resource=terminal]'))
    await clickCenter(page,'.resource-mention[data-resource=terminal]')
    await waitFor(page,()=>!!document.querySelector('.terminal-host'))
    await t.waitFor(async()=>{const state=await readTabs(page);assert.equal(state.selected,tabKey(state.tabs.find(tab=>tab.kind==='terminal'&&tab.terminalId===terminal.id)))})
  })
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  await t.test('CTXMENT-MEN-14',async()=>{
    await waitFor(page,()=>!!document.querySelector('.resource-mention[data-resource=project]:not(:disabled)'))
    await clickCenter(page,'.resource-mention[data-resource=project]')
    await waitFor(page,id=>{const root=document.querySelector('#workspace-explorer [data-root="'+id+'"]');return root?.getBoundingClientRect().height>0&&root.querySelector('.tree-head-toggle')===document.activeElement},project.id)
  })
  await packCommand(page,'terminal.close',page.scope,{id:terminal.id})
  const checkout=(await packCommand(page,'workspace.projects',page.scope)).projects[0]
  const removed=await packCommand(page,'worktree.remove',{...page.scope,projectId:project.id,worktreeId:checkout.worktreeId},{confirmed:true})
  assert.equal(removed.items[0].state,'done')
  await t.test('CTXMENT-MEN-11',async()=>await waitFor(page,()=>{const terminal=document.querySelector('.resource-mention[data-resource=terminal]'),project=document.querySelector('.resource-mention[data-resource=project]');return terminal?.disabled&&terminal.textContent==='@Terminal de análise'&&project?.disabled&&project.textContent==='@Projeto revisão'}))
  await t.test('CTXMENT-MEN-15 legacy and external chips',async()=>{
    const legacy='@session[id='+peer.sessionId+',label=Nome%20antigo] @terminal[id='+foreignTerminal.id+',label=Terminal%20externo] @session[id='+foreignSession.sessionId+',label=Sess%C3%A3o%20externa] @session[id=abc,label=%ZZ/foo]'
    await packCommand(page,'chat.send',origin,{text:legacy})
    await waitFor(page,()=>[...document.querySelectorAll('.user-bubble')].some(el=>el.textContent.includes('@session[id=abc,label=%ZZ/foo]')&&el.textContent.includes('@Revisão final')))
    const values=await page.eval(()=>[...document.querySelectorAll('.resource-mention')].filter(el=>el.textContent.includes('extern')).map(el=>[el.textContent,el.disabled]))
    assert.deepEqual(values,[['@Terminal externo',true],['@Sessão externa',true]])
  })
  await t.test('CTXMENT-MEN-18',async()=>{
    const failureFlag=join(page.dir,'mention-list-failure')
    await writeFile(failureFlag,'')
    await page.eval(sel=>document.querySelector(sel).focus(),textarea)
    await page.type('@zzzz-inexistente')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Carregando…')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Falha de menções no ensaio')
    await removeFile(failureFlag)
    await page.key('Escape')
    await page.selectAll()
    await page.chord('Backspace')
    await page.type('@zzzz-inexistente')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Nenhum projeto, arquivo, terminal ou sessão correspondente'&&!document.querySelector('.composer-menu [role=option]'))
    await page.key('Escape')
    await page.selectAll()
    await page.chord('Backspace')
  })
  await packCommand(page,'terminal.close',foreign,{id:foreignTerminal.id})
  await t.test('CTXMENT-MEN-19',async()=>{
    for(const theme of themeIds.toReversed()){
      await page.eval(()=>document.querySelector('.rail-settings').click())
      await waitFor(page,()=>!!document.querySelector('[data-settings-page=appearance]'))
      await reviewTheme(page,theme)
      await page.eval(()=>document.querySelector('.activity-rail [aria-label="Atividades"]').click())
      await waitFor(page,()=>{
        const chip=document.querySelector('.resource-mention[data-resource=session]:not(:disabled)')
        if(!chip||!chip.getBoundingClientRect().width)return false
        const style=getComputedStyle(chip)
        return style.color!==style.backgroundColor
      })
    }
    await page.resize([700,480])
    await waitFor(page,()=>{
      if(innerWidth!==700)return false
      const chip=document.querySelector('.resource-mention[data-resource=session]:not(:disabled)')
      if(!chip)return false
      chip.focus()
      return document.activeElement===chip
    })
    await page.key('Enter')
    await waitFor(page,()=>[...document.querySelectorAll('[role=tab][aria-selected=true]')].some(el=>el.textContent==='Revisão final'))
  })
})

test('NATURAL-UI ferramentas de comunicação exibem nomes sem identificadores internos',async t=>{
  const {page,origin}=await packActivityPage(t)
  const id=crypto.randomUUID(),operationId=crypto.randomUUID()
  await withStore(page,store=>{
    const at=Date.now()
    const append=(kind,payload)=>store.append({target:origin,operationId:crypto.randomUUID()},kind,{...payload,at})
    append('chat.item',{kind:'tool',itemId:'natural-status',name:'mirai_mirai_session_status',input:{id},state:'completed',output:JSON.stringify({id,title:'Combos da Briar',lastAssistantMessage:'PrintName 5'})})
    append('chat.item',{kind:'tool',itemId:'natural-history',name:'mcp__mirai__mirai_session_history',input:{name:'combos da briar'},state:'completed',output:JSON.stringify({id,title:'Combos da Briar',messages:[{role:'assistant',text:'Combo Q W E'}]})})
    append('chat.item',{kind:'tool',itemId:'natural-send',name:'mirai_mirai_send_message',input:{name:'Combos da Briar',operationId,text:'Envie o resumo'},state:'completed',output:JSON.stringify({accepted:true,sessionId:id})})
    append('chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'opencode',text:'O trabalho anterior foi consultado.',streaming:false})
  })
  await waitFor(page,()=>!!document.querySelector('.work-group > .fold-toggle'))
  await page.eval(()=>document.querySelector('.work-group > .fold-toggle').click())
  await waitFor(page,()=>document.querySelectorAll('.work-group-rows .tool-toggle').length===3)
  const labels=await page.eval(()=>[...document.querySelectorAll('.work-group-rows .tool-toggle')].map(el=>el.textContent))
  assert.deepEqual(labels,['Consultar status da sessãoCombos da Briar','Consultar histórico da sessãocombos da briar','Enviar mensagem à sessãoCombos da Briar'])
  await page.eval(()=>{for(const el of document.querySelectorAll('.work-group-rows .tool-toggle'))el.click()})
  const expanded=await page.eval(()=>document.querySelector('.work-group-rows').textContent)
  assert.ok(expanded.includes('Combo Q W E')&&expanded.includes('Envie o resumo'))
  assert.ok(!expanded.includes(id)&&!expanded.includes(operationId))
})

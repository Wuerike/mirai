import { tabKey } from '@mirai/contracts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { activityWithSessions, chooseFromTabMenu, clickCenter, clickTabLabel, dragDivider, fixtureActivityButton, openFixtureActivity, packCommand, paneSelections, paneWidths, readTabs, resizeView, splitByDrag, tabPoint, waitPaneSelections } from './shared.mjs'

test('Reabrir aba separa atividades e ignora sessões encerradas',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const first=await page.eval(selector=>document.querySelector(selector+'[aria-current=page] .nav-activity-title').textContent,fixtureActivityButton)
  const second=first==='Desktop test'?'Outro ambiente':'Desktop test'
  const source=first==='Desktop test'?page:page.secondary
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await t.waitFor(async()=>assert.equal((await packCommand(page,'tabs.read',source.scope)).tabs.length,2))
  const {tabs:[,ended]}=await packCommand(page,'tabs.read',source.scope)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await t.waitFor(async()=>assert.equal((await packCommand(page,'tabs.read',source.scope)).tabs.length,0))
  await packCommand(page,'session.end',ended.target)
  await openFixtureActivity(page,second)
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await openFixtureActivity(page,first)
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(()=>!!document.querySelector('.main-notice[role=alert]')),false)
  await openFixtureActivity(page,second)
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(()=>!!document.querySelector('.main-notice[role=alert]')),false)
})

test('Reabrir aba preserva a conversa do subagente e descarta o histórico ao reiniciar',async t=>{
  const page=await activityWithSessions(t,1)
  const {tabs,revision}=await readTabs(page)
  const child={kind:'subagent',name:'Revisar arquivos',toolUseId:'test-tool-use',target:tabs[0].target}
  await packCommand(page,'tabs.save',page.scope,{tabs:[...tabs,child],revision,selected:tabKey(child)})
  await page.reload()
  await waitPaneSelections(page,child.name)
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,child.name)
  assert.deepEqual((await readTabs(page)).tabs,[...tabs,child])
  await page.chord('Mod+W')
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,tabs))
  await page.restart()
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+Shift+T')
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,[]))
})

test('PACK-092 Reabrir restaura divisão proporção ordem e seleção',async t=>{
  const page=await activityWithSessions(t,4)
  await resizeView(page,1330,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 3','Sessão 4')
  const [one,two,three,four]=(await readTabs(page)).tabs.map(tabKey)
  await page.drag(await tabPoint(page,'Sessão 3'),await tabPoint(page,'Sessão 1',.2))
  await clickTabLabel(page,'Sessão 1')
  await dragDivider(page,.65)
  const groups=[{id:'primary',keys:[three,one,two],selected:one},{id:'secondary',keys:[four],selected:four}]
  await t.waitFor(async()=>{
    const {layout}=await readTabs(page)
    assert.deepEqual(layout.groups,groups)
    assert.equal(layout.focus,'primary')
    assert.ok(Math.abs(layout.ratio-.65)<.005,JSON.stringify(layout))
  },{timeout:8000})
  const saved=await readTabs(page)
  await page.restart()
  await resizeView(page,1330,900)
  await waitFor(page,()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 4')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].map(tab=>tab.textContent)),['Sessão 3','Sessão 1','Sessão 2','Sessão 4'])
  const geometry=await page.eval(()=>[...document.querySelectorAll('#workspace-main [role=tabpanel]')].map(pane=>[pane.dataset.focused,pane.getBoundingClientRect().width]))
  assert.equal(geometry.length,2)
  assert.deepEqual(geometry.map(([focused])=>focused),['true','false'])
  assert.ok(Math.abs(geometry[0][1]/(geometry[0][1]+geometry[1][1])-.65)<.005)
  assert.deepEqual(await readTabs(page),saved)
  assert.deepEqual(saved.layout.groups,groups)
  assert.deepEqual(saved.tabs.map(tabKey),[three,one,two,four])
})

test('PACK revisão concorrente reaplica a seleção existente e não reabre sessão encerrada',async t=>{
  const page=await activityWithSessions(t,4)
  const {tabs}=await readTabs(page)
  for(const [title,ended,selected,remaining] of [
    ['Sessão 2',tabs[0],tabs[1],tabs.slice(1)],
    ['Sessão 3',tabs[2],tabs[1],[tabs[1],tabs[3]]],
  ]){
    await page.tabSaveGate('pause')
    try{
      await clickTabLabel(page,title)
      await t.waitFor(async()=>assert.equal(await page.tabSaveGate('waiting'),true),{timeout:8000})
      await packCommand(page,'session.end',ended.target)
    }finally{await page.tabSaveGate('resume')}
    await t.waitFor(async()=>{
      const saved=await readTabs(page)
      assert.deepEqual(saved.tabs,remaining)
      assert.equal(saved.selected,tabKey(selected))
    },{timeout:8000})
    await waitFor(page,()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='Sessão 2')
    assert.equal(await page.eval(()=>document.querySelector('#workspace-main .notice[role=alert]')?.textContent ?? null),null)
  }
})

test('PACK-081 Divisão monta duas áreas distintas',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  await chooseFromTabMenu(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  const file=await page.eval(()=>document.querySelector('.file-crumbs').textContent)
  const creationLabels=['Nova sessão','Novo terminal','Novo arquivo']
  for(const open of [()=>clickCenter(page,'.workspace-tabs button[aria-label="Nova aba"]'),()=>page.chord('Mod+N')]){
    await open()
    await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].map(item=>item.textContent)),creationLabels)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.new-tab-menu:popover-open'))
  }
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1',file)
  await waitFor(page,()=>document.querySelector('.composer-field textarea')&&document.querySelector('.file-view .monaco-editor'))
  const geometry=await page.eval(()=>[...document.querySelectorAll('#workspace-main [role=tabpanel]')].map(pane=>{
    const {left,right,top,bottom}=pane.getBoundingClientRect()
    return {left,right,top,bottom,label:document.getElementById(pane.getAttribute('aria-labelledby'))?.textContent,
      content:pane.querySelector('.chat-composer') ? 'conversa' : pane.querySelector('.file-view .monaco-editor') ? 'arquivo' : null}
  }))
  assert.equal(geometry.length,2)
  const [left,right]=geometry
  assert.deepEqual([left.label,left.content,right.label,right.content],['Sessão 1','conversa',file,'arquivo'])
  assert.ok(left.left<left.right && left.right<=right.left && right.left<right.right)
  assert.deepEqual([left.top,left.bottom],[right.top,right.bottom])
  await clickCenter(page,'.workspace-tabs[data-pane="secondary"] button[aria-label="Nova aba"]')
  await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].map(item=>item.textContent)),creationLabels)
})

test('Troca direta entre colunas e linhas mantém as duas abas e os puxadores',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1440,840)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await waitFor(page,()=>document.querySelectorAll('.conversation-body').length===2)
  await page.eval(()=>{window.originalPanes=[...document.querySelectorAll('.workspace-pane-content')]})
  for(const [side,target,orientation,first] of [
    ['bottom',0,'horizontal',1],['left',1,'vertical',2],
    ['top',1,'horizontal',2],['right',0,'vertical',1],
  ]){
    const from=await tabPoint(page,'Sessão 2')
    const to=await page.eval((side,index)=>{
      const rect=document.querySelectorAll('.workspace-pane-content')[index].getBoundingClientRect()
      return {x:side==='left'?rect.left+8:side==='right'?rect.right-8:rect.left+rect.width/2,
        y:side==='top'?rect.top+8:side==='bottom'?rect.bottom-8:rect.top+rect.height/2}
    },side,target)
    if(side==='bottom'){
      const press={button:'left',buttons:1,clickCount:1}
      await page.pointer({...press,...from,type:'mousePressed'})
      await page.pointer({...press,...to,type:'mouseMoved'})
      await waitFor(page,()=>document.querySelectorAll('.workspace-pane-content[data-split-edge=bottom]').length===2)
      await page.key('Escape')
      await page.pointer({...press,...to,type:'mouseReleased',buttons:0})
      await waitFor(page,()=>!document.querySelector('[data-split-edge]') && document.querySelector('.pane-divider[aria-orientation=vertical]'))
    }
    await page.drag(from,to)
    await waitFor(page,axis=>document.querySelector('.pane-divider')?.ariaOrientation===axis,orientation)
    await waitPaneSelections(page,'Sessão '+first,'Sessão '+(3-first))
    assert.deepEqual(await page.eval(()=>{
      const divider=document.querySelector('.pane-divider')
      const style=getComputedStyle(divider,'::before')
      return [document.querySelectorAll('.pane-divider').length,window.originalPanes.every(el=>el.isConnected),
        (style.backgroundImage.match(/radial-gradient/g)??[]).length]
    }),[1,true,3])
    await t.waitFor(async()=>{
      const strip=await readTabs(page)
      assert.equal(strip.layout.split.axis,orientation==='horizontal'?'rows':'columns')
      assert.equal(strip.layout.groups.length,2)
      assert.equal(strip.layout.focus,'secondary')
    })
  }
  const saved=await readTabs(page)
  await page.reload()
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  assert.deepEqual(await readTabs(page),saved)
})

test('As abas formam e restauram quatro painéis com divisores nos dois eixos',async t=>{
  const page=await activityWithSessions(t,5)
  await resizeView(page,1440,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 4','Sessão 5')
  await page.drag(await tabPoint(page,'Sessão 3'),await tabPoint(page,'Sessão 5',.8))
  await waitPaneSelections(page,'Sessão 4','Sessão 3')
  await splitByDrag(page,'bottom','.workspace-tabs[data-pane="primary"]')
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 3')
  await splitByDrag(page,'bottom','.workspace-tabs[data-pane="secondary"]')
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 5','Sessão 3')
  const positions=await page.eval(()=>[...document.querySelectorAll('.workspace-pane-content')].map(el=>{
    const {x,y}=el.getBoundingClientRect()
    return [x,y]
  }))
  assert.deepEqual(positions,[[...positions[0]],[positions[0][0],positions[1][1]],[positions[2][0],positions[0][1]],[positions[2][0],positions[1][1]]])
  assert.ok(positions[0][1]<positions[1][1] && positions[0][0]<positions[2][0])
  await page.eval(()=>document.querySelector('.pane-divider[aria-orientation=horizontal]').focus())
  await page.chord('ArrowDown')
  await t.waitFor(async()=>assert.ok((await readTabs(page)).layout.rowRatio>.5))
  const saved=await readTabs(page)
  await page.reload()
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 5','Sessão 3')
  assert.deepEqual(await readTabs(page),saved)
})

test('PACK-100 Cada painel mantém sua seleção',async t=>{
  const page=await activityWithSessions(t,3)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await waitFor(page,()=>document.querySelectorAll('#workspace-main [role=tabpanel] textarea').length===2)
  await page.eval(()=>{window.packRightComposer=document.querySelectorAll('#workspace-main [role=tabpanel] textarea')[1]})
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.equal(await page.eval(()=>document.querySelectorAll('#workspace-main [role=tabpanel] textarea')[1]===window.packRightComposer),true)
  await chooseFromTabMenu(page,'Nova sessão','.workspace-tabs[data-pane="secondary"]')
  await waitPaneSelections(page,'Sessão 1','Sessão 4')
  await clickTabLabel(page,'Sessão 3')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
})

test('PACK-089 Divisor mantém as duas seleções',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1330,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  const before=await paneWidths(page)
  await dragDivider(page,.62)
  const after=await paneWidths(page)
  assert.ok(after[0]>before[0]+30 && after[1]<before[1]-30,JSON.stringify({before,after}))
  assert.deepEqual(await paneSelections(page),['Sessão 2','Sessão 3'])
  await t.waitFor(async()=>{
    const {layout}=await readTabs(page)
    assert.ok(Math.abs(layout.ratio-.62)<.01,JSON.stringify(layout))
  },{timeout:8000})
  await page.restart()
  await resizeView(page,1330,900)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  const restored=await paneWidths(page)
  assert.equal(restored.length,2)
  assert.ok(restored.every((width,i)=>Math.abs(width-after[i])<=1),JSON.stringify({after,restored}))
})

import { seedProjects } from '../git-explorer.mjs'
import { tabKey } from '@mirai/contracts'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activityWithSessions, chooseFromTabMenu, clickCenter, clickTabLabel, keyboardPanes, packCommand, paneSelections, paneWidths, readTabs, resizeView, splitByDrag, tabPoint, waitPaneSelections } from './shared.mjs'

async function dragTabToPane(page,title,pane,position){
  const destination=await page.eval((pane,position)=>{
    const bounds=document.querySelectorAll('.workspace-pane-content')[pane].getBoundingClientRect()
    return {x:bounds.left+bounds.width*position,y:bounds.top+bounds.height/2}
  },pane,position)
  await page.drag(await tabPoint(page,title),destination)
}

test('PACK-080 Cinco tipos preservam identidade ao reordenar',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1800,900)
  const {tabs:[session],revision}=await readTabs(page)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await writeFile(join(root,'ensaio.txt'),'Texto do arquivo de revisão')
  const [project]=await seedProjects(page,['Projeto de ensaio'],{'mudanca.txt':'anterior\n'})
  await writeFile(join(project.path,'mudanca.txt'),'mudança em andamento\n')
  const {id,name,path}=await packCommand(page,'terminal.create',page.scope)
  const tabs=[session,
    {kind:'file',target:page.scope,path:'ensaio.txt'},
    {kind:'terminal',target:page.scope,terminalId:id,name,path},
    {kind:'diff',target:{...page.scope,projectId:project.projectId,worktreeId:project.worktreeId},name:project.name,path:project.path},
    {kind:'subagent',target:session.target,toolUseId:'ensaio-revisor',name:'Revisor de ensaio'},
  ]
  const expected=['Sessão 1','ensaio.txt','Terminal · '+name,'Diff · '+project.name,'Revisor de ensaio']
  const keys=tabs.map(tabKey)
  await packCommand(page,'tabs.save',page.scope,{tabs,selected:keys[0],revision})
  await page.reload()
  const selector='.workspace-tabs .workspace-tab [role=tab]'
  await waitFor(page,s=>document.querySelectorAll(s).length===5,selector)
  const original=await page.eval(selector=>{
    window.packOriginalTabs=[...document.querySelectorAll(selector)]
    return window.packOriginalTabs.map(node=>[node.textContent,node.closest('.workspace-tab').dataset.tabKey])
  },selector)
  assert.deepEqual(original,expected.map((title,i)=>[title,keys[i]]))
  const order=[0,1,2,3,4]
  for(let iteration=0;iteration<tabs.length;iteration++){
    const source=order.at(-1),destination=order[0]
    await page.drag(await tabPoint(page,expected[source]),await tabPoint(page,expected[destination],.2))
    order.unshift(order.pop())
    const observed=await page.eval(selector=>[...document.querySelectorAll(selector)].map(node=>
      [node.textContent,node.closest('.workspace-tab').dataset.tabKey,window.packOriginalTabs.indexOf(node)]),selector)
    assert.deepEqual(observed,order.map(i=>[expected[i],keys[i],i]))
    assert.deepEqual(await paneSelections(page),[expected[0]])
    await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,order.map(i=>tabs[i])),{timeout:8000})
  }
})

test('PACK-091 Esvaziar um lado reúne o espaço',async t=>{
  const {page,sessions}=await keyboardPanes(t,[1],[2])
  await resizeView(page,1440,900)
  const keys=sessions.map(tabKey)
  const titles=['Sessão 1','Sessão 2']
  for(const action of ['fechar','mover']){
    for(const source of [0,1]){
      const other=1-source
      const {revision}=await readTabs(page)
      const groups=keys.map((key,i)=>({id:i===0?'primary':'secondary',keys:[key],selected:key}))
      const layout={groups,focus:groups[source].id,ratio:.5}
      await packCommand(page,'tabs.save',page.scope,{revision,layout,tabs:sessions,selected:keys[source]})
      await page.reload()
      await waitPaneSelections(page,...titles)
      const total=await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)
      const divided=await paneWidths(page)
      assert.ok(divided.length===2 && divided.every(width=>width<total-100))
      if(action==='fechar')await clickCenter(page,`.workspace-tabs[data-pane="${groups[source].id}"] .tab-close`)
      else await dragTabToPane(page,titles[source],other,.5)
      const selection=action==='fechar' ? other : source
      const remaining=action==='fechar' ? [other] : [other,source]
      await waitPaneSelections(page,titles[selection])
      assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab]')].map(tab=>
        [tab.textContent,tab.closest('.workspace-tab').dataset.tabKey])),remaining.map(i=>[titles[i],keys[i]]))
      // Reuniting panes can restore the pinned explorer. Measure the available area after layout.
      const available=await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)
      assert.deepEqual(await paneWidths(page),[available],`${action} o lado ${source} devolve a área inteira`)
      assert.equal(await page.eval(()=>!!document.querySelector('.pane-divider')),false)
      await t.waitFor(async()=>{
        const saved=await readTabs(page)
        assert.deepEqual(saved.layout.groups,[{id:groups[other].id,keys:remaining.map(i=>keys[i]),selected:keys[selection]}])
      },{timeout:8000})
    }
  }
})

test('A prévia da aba acompanha o ponteiro fora da barra até soltar ou cancelar',async t=>{
  const page=await activityWithSessions(t,2)
  const from=await tabPoint(page,'Sessão 2')
  const start=await page.eval(()=>{
    const {x,y}=document.querySelector('.workspace-tab[data-selected=true]').getBoundingClientRect()
    return {x,y}
  })
  await page.pointer({type:'mousePressed',button:'left',buttons:1,clickCount:1,...from})
  for(const [dx,dy] of [[30,80],[-120,140]]){
    const x=from.x+dx,y=from.y+dy
    await page.pointer({type:'mouseMoved',button:'left',buttons:1,x,y})
    await waitFor(page,(x,y)=>{
      const preview=document.querySelector('.tab-drag-preview')
      const box=preview?.getBoundingClientRect()
      return preview?.textContent==='Sessão 2' && Math.abs(box.x-x)<1 && Math.abs(box.y-y)<1
    },start.x+dx,start.y+dy)
    assert.ok(await page.eval((x,y)=>!!document.elementFromPoint(x,y)?.closest('.workspace-pane-content'),x,y))
  }
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.tab-drag-preview,[data-dragging]'))
  await page.pointer({type:'mouseReleased',button:'left',buttons:0,...from})
  assert.deepEqual(await paneSelections(page),['Sessão 2'])
})

test('PACK-087 Arraste insere sem duplicação na posição indicada',async t=>{
  const page=await activityWithSessions(t,4)
  await resizeView(page,1440,900)
  const [one,two,three,four]=(await readTabs(page)).tabs.map(tabKey)
  await page.drag(await tabPoint(page,'Sessão 4'),await tabPoint(page,'Sessão 2',.2))
  await waitFor(page,()=>!document.querySelector('.tab-drag-preview,[data-dragging]'))
  const order=()=>page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].map(tab=>tab.textContent))
  assert.deepEqual(await order(),['Sessão 1','Sessão 4','Sessão 2','Sessão 3'])
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[one,four,two,three]),{timeout:8000})
  await page.drag(await tabPoint(page,'Sessão 1'),{x:15,y:300})
  assert.deepEqual(await order(),['Sessão 1','Sessão 4','Sessão 2','Sessão 3'])
  assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[one,four,two,three])
})

test('PACK-088 Soltar na lateral cria duas barras',async t=>{
  const page=await activityWithSessions(t,3)
  await dragTabToPane(page,'Sessão 3',0,.04)
  await waitPaneSelections(page,'Sessão 3','Sessão 2')
  const orders=()=>page.eval(()=>[...document.querySelectorAll('.workspace-tabs .tab-strip')]
    .map(list=>[...list.querySelectorAll('[role=tab]')].map(tab=>tab.textContent)))
  assert.deepEqual(await orders(),[['Sessão 3'],['Sessão 1','Sessão 2']])
  await dragTabToPane(page,'Sessão 3',0,.04)
  assert.deepEqual(await orders(),[['Sessão 3'],['Sessão 1','Sessão 2']])
  await clickCenter(page,'.workspace-tabs[data-pane="secondary"] .tab-close')
  await waitPaneSelections(page,'Sessão 2')
  assert.deepEqual(await orders(),[['Sessão 1','Sessão 2']])
  assert.deepEqual(await paneWidths(page),[await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)])
})

test('PACK-090 Mover entre lados preserva conteúdo e processo',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1440,900)
  await chooseFromTabMenu(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const terminalTitle=(await paneSelections(page))[0]
  const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
  assert.ok(Number.isInteger(terminal.pid) && terminal.pid>0)
  const shell=(input)=>packCommand(page,'terminal.write',page.scope,{id:terminal.id,input})
  const windows=process.platform==='win32'
  await shell(windows ? 'set "PACK_TAB_STATE=permanece"\recho estado:%PACK_TAB_STATE%\r' : 'PACK_TAB_STATE=permanece; echo "estado:$PACK_TAB_STATE"\r')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('estado:permanece'))
  await chooseFromTabMenu(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  await t.waitFor(async()=>assert.ok((await readTabs(page)).tabs.some(tab=>tab.kind==='file')),{timeout:8000})
  const file=(await readTabs(page)).tabs.find(tab=>tab.kind==='file')
  assert.ok(file)
  const fileTitle=(await paneSelections(page))[0]
  await splitByDrag(page)
  await waitPaneSelections(page,terminalTitle,fileTitle)
  const draft='Edição local ainda pendente'
  await waitFor(page,()=>document.querySelector('.file-view .view-lines'))
  await clickCenter(page,'.file-view .view-lines')
  await page.type(draft)
  await waitFor(page,()=>document.querySelector('.file-status [role=status]')?.textContent==='Não salvo')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('estado:permanece'))
  await page.eval(()=>{window.packTerminal=document.querySelector('.xterm')})
  await dragTabToPane(page,terminalTitle,1,.55)
  await waitPaneSelections(page,'Sessão 1',terminalTitle)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=secondary] .xterm')===window.packTerminal),true)
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
  await shell(windows ? 'echo depois:%PACK_TAB_STATE%\r' : 'echo "depois:$PACK_TAB_STATE"\r')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('depois:permanece'))

  await clickTabLabel(page,fileTitle)
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Edição local ainda pendente'))
  await page.eval(()=>{window.packFile=document.querySelector('.file-view')})
  await dragTabToPane(page,fileTitle,0,.5)
  await waitPaneSelections(page,fileTitle,terminalTitle)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] .file-view')===window.packFile),true)
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'Não salvo')
  assert.equal((await packCommand(page,'files.read',file.target,{path:file.path})).content,'')
  assert.equal((await packCommand(page,'draft.read',file.target,{path:file.path})).content,draft)

  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await clickCenter(page,'.composer-field textarea')
  await page.type('Mensagem em preparação')
  await page.eval(()=>{window.packComposer=document.querySelector('.composer-field textarea')})
  await dragTabToPane(page,'Sessão 1',1,.5)
  await waitPaneSelections(page,fileTitle,'Sessão 1')
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=secondary] textarea')===window.packComposer),true)
  assert.equal(await page.eval(()=>window.packComposer.value),'Mensagem em preparação')
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
})

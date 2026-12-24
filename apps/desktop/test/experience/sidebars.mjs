import assert from 'node:assert/strict'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activityWithSessions, checkColumns, clickCenter, clickTabLabel, dragDivider, paneSelections, paneWidths, readTabs, resizeHandle, resizeView, splitByDrag, waitPaneSelections } from './shared.mjs'

test('Laterais flutuantes ajustam a largura visível na janela mínima e preservam a preferência',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,500,580)
  await waitFor(page,()=>document.querySelector('.shell[data-nav-collapsed][data-explorer-collapsed]'))
  for(const [toggle,handle,panel,delta,initial,final] of [
    ['[data-nav-toggle]','.sidebar-resizer','#navigation-panel',-60,400,340],
    ['[data-explorer-toggle]','.explorer-resizer','#workspace-explorer',-60,300,360],
  ]){
    await clickCenter(page,toggle)
    await waitFor(page,(s,w)=>document.querySelector(s)?.offsetWidth===w && document.querySelector(s).contains(document.activeElement),panel,initial)
    assert.ok(await page.eval((s,p)=>{
      const edge=document.querySelector(s).getBoundingClientRect()
      const panel=document.querySelector(p).getBoundingClientRect()
      const x=edge.left+edge.width/2
      return document.elementFromPoint(x,edge.top+30)===document.querySelector(s) &&
        Math.abs(x-(s==='.sidebar-resizer'?panel.right:panel.left))<=3
    },handle,panel))
    await resizeHandle(page,handle,delta)
    await waitFor(page,(s,w)=>document.querySelector('.drawer-backdrop') && document.querySelector(s)?.offsetWidth===w,panel,final)
    assert.equal(await page.eval(()=>document.querySelector('.conversation-body').offsetWidth),438)
    await page.key('Escape')
    await waitFor(page,s=>document.activeElement.matches(s),toggle)
    await clickCenter(page,toggle)
    await waitFor(page,(s,w)=>document.querySelector(s)?.offsetWidth===w && document.querySelector(s).contains(document.activeElement),panel,final)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  }
  await resizeView(page,1440,760)
  await checkColumns(page,[388,674,360])
})

test('Laterais flutuantes partem da borda visível quando a preferência excede a janela',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1800,760)
  for(const [handle,key] of [['.sidebar-resizer','End'],['.explorer-resizer','Home']]){
    await page.eval(s=>document.querySelector(s).focus(),handle)
    await page.chord(key)
    await waitFor(page,s=>document.querySelector(s).ariaValueNow==='560',handle)
  }
  await resizeView(page,500,580)
  for(const [shortcut,handle,delta,initial,reset] of [
    ['Mod+B','.sidebar-resizer',-20,404,400],
    ['Mod+Alt+B','.explorer-resizer',20,440,300],
  ]){
    await page.chord(shortcut)
    await waitFor(page,(s,width)=>document.querySelector(s)?.ariaValueNow===String(width),handle,initial)
    await resizeHandle(page,handle,delta)
    await waitFor(page,(s,width)=>document.querySelector(s).ariaValueNow===String(width),handle,initial-20)
    await resizeHandle(page,handle,0)
    await waitFor(page,(s,width)=>document.querySelector(s).ariaValueNow===String(width),handle,reset)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  }
})

test('Laterais flutuantes encaixam ao soltar sem deslocar os chats durante o gesto',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1600,760)
  await splitByDrag(page)
  await checkColumns(page,[448,566,566,0])
  await page.chord('Mod+Alt+B')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && document.querySelector('.explorer-resizer'))
  const start=await page.eval(()=>{
    const r=document.querySelector('.explorer-resizer').getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+70,button:'left',buttons:1,clickCount:1}
  })
  await page.pointer({...start,type:'mousePressed'})
  await page.pointer({...start,type:'mouseMoved',x:start.x+48})
  await checkColumns(page,[448,566,566,252])
  assert.ok(await page.eval(()=>!!document.querySelector('.drawer-backdrop')))
  await page.pointer({...start,type:'mouseReleased',buttons:0,x:start.x+48})
  await checkColumns(page,[448,438,438,252])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  await resizeView(page,1280,760)
  await page.chord('Mod+B')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && document.querySelector('.sidebar-resizer'))
  await resizeHandle(page,'.sidebar-resizer',-64)
  await checkColumns(page,[384,438,438,0])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
})

test('Laterais flutuantes aceitam teclado e encaixam sem substituir a outra lateral',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,800,660)
  await waitFor(page,()=>document.querySelector('.shell[data-explorer-collapsed]') &&
    document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
  await page.eval(()=>document.querySelector('[data-explorer-toggle]').focus())
  await page.key('Enter')
  // App focuses the active tab in both the drawer effect and the next frame.
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') &&
    document.activeElement.matches('#workspace-explorer .explorer-tab[aria-selected=true]'))
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(resolve)))
  await page.eval(()=>document.querySelector('.explorer-resizer').focus())
  await page.chord('ArrowRight')
  await checkColumns(page,[48,450,284])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop') && document.activeElement.matches('.explorer-resizer'))
  await page.eval(()=>document.querySelector('[data-nav-toggle]').focus())
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') &&
    document.activeElement.matches('#navigation-panel button'))
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.querySelector('#navigation-panel').offsetWidth===220 && document.querySelector('.drawer-backdrop'))
  await checkColumns(page,[48,450,284])
  await page.key('Escape')
  await resizeView(page,1008,660)
  await checkColumns(page,[268,438,284])
})

test('Divisores laterais limitam o explorador também com uma sessão',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,760)
  await resizeHandle(page,'.explorer-resizer',-120)
  await checkColumns(page,[448,438,376])
  assert.equal(await page.eval(()=>localStorage.getItem('mirai.explorer.width')),'376')
  await page.reload()
  await checkColumns(page,[448,438,376])
})

test('Divisores laterais preservam os painéis, o foco e os limites anunciados',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1680,760)
  await splitByDrag(page)
  await checkColumns(page,[448,454,454,300])
  for(const [handle,delta,key,limit,widths] of [
    ['.explorer-resizer',-120,'Home',332,[448,438,438,332]],
    ['.sidebar-resizer',120,'End',432,[480,438,438,300]],
  ]){
    await resizeHandle(page,handle,delta)
    await checkColumns(page,widths)
    await page.eval(s=>document.querySelector(s).focus(),handle)
    await page.chord(key)
    assert.deepEqual(await page.eval(()=>[document.activeElement.ariaValueNow,document.activeElement.ariaValueMax]),[String(limit),String(limit)])
    await resizeHandle(page,handle,0)
    await checkColumns(page,[448,454,454,300])
  }
  await resizeView(page,1400,760)
  await resizeHandle(page,'.sidebar-resizer',120)
  await checkColumns(page,[504,438,438,0])
  await resizeHandle(page,'.sidebar-resizer',0)
  await checkColumns(page,[448,466,466,0])
  await resizeView(page,1600,760)
  await resizeHandle(page,'.sidebar-resizer',-60)
  await checkColumns(page,[388,596,596,0])
  await resizeView(page,1598,760)
  await checkColumns(page,[388,595,595,0])
  await resizeView(page,1600,760)
  await checkColumns(page,[388,444,444,300])
  await resizeView(page,1586,760)
  await resizeHandle(page,'.sidebar-resizer',-14)
  await checkColumns(page,[374,596,596,0])
  await page.eval(()=>document.querySelector('[data-explorer-toggle]').click())
  await checkColumns(page,[374,444,444,300])
  await resizeHandle(page,'.sidebar-resizer',0)
  await checkColumns(page,[386,438,438,300])
  await resizeView(page,1584,760)
  await resizeHandle(page,'.sidebar-resizer',-20)
  await resizeView(page,1250,760)
  await page.eval(()=>document.querySelector('[data-explorer-toggle]').click())
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && !document.querySelector('#workspace-explorer').hidden)
  await page.key('Escape')
  await checkColumns(page,[48,591,591,0])
})

test('Navegação fechada libera espaço para o explorador e a divisão',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1680,760)
  await splitByDrag(page)
  await checkColumns(page,[448,454,454,300])
  await page.eval(()=>document.querySelector('[data-nav-toggle]').click())
  for(const [width,chat,right] of [[1300,464,300],[1248,438,300],[1247,590,0],[1248,438,300],[1680,654,300]]){
    await resizeView(page,width,760)
    await checkColumns(page,[48,chat,chat,right])
  }
})

test('PACK Divisor respeita 438 px úteis e restaura os grupos após compactar',async t=>{
  const page=await activityWithSessions(t,3)
  const chats=()=>page.eval(()=>[...document.querySelectorAll('.conversation-body')].map(el=>el.getBoundingClientRect().width))
  await resizeView(page,943,768)
  for(const side of ['right','bottom']){
    await splitByDrag(page,side)
    assert.deepEqual(await paneSelections(page),['Sessão 3'])
  }
  await resizeView(page,944,768)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await chats(),[438,438])
  await resizeView(page,1200,768)
  for(const [position,index] of [[.02,0],[.98,1]]){
    await dragDivider(page,position)
    await t.waitFor(async()=>assert.equal((await chats())[index],438))
  }
  await dragDivider(page,.56)
  await t.waitFor(async()=>assert.ok(Math.abs((await readTabs(page)).layout.ratio-.56)<.01))
  const saved=await readTabs(page),widths=await paneWidths(page)
  await resizeView(page,944,768)
  assert.deepEqual(await chats(),[438,438])
  await resizeHandle(page,'.pane-divider',4)
  await page.eval(()=>document.querySelector('.pane-divider').focus())
  await page.chord('ArrowRight')
  assert.deepEqual(await readTabs(page),saved)
  for(const width of [943,500]){
    await resizeView(page,width,768)
    await waitPaneSelections(page,'Sessão 3')
    assert.deepEqual(await chats(),[width-62])
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab]')].map(tab=>tab.textContent)),['Sessão 1','Sessão 2','Sessão 3'])
    assert.equal(await page.eval(()=>!!document.querySelector('.pane-divider')),false)
    assert.deepEqual(await readTabs(page),saved)
  }
  await resizeView(page,1200,768)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await paneWidths(page),widths)
  assert.deepEqual(await readTabs(page),saved)
  await resizeView(page,500,768)
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1')
  await resizeView(page,1200,768)
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await paneWidths(page),widths)
})

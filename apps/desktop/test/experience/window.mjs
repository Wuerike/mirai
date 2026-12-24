import { appearance, selectTheme } from '../appearance.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { activityWithSessions, captureReview, checkColumns, clickCenter, clickTabLabel, decideTitle, message, readTabs, resizeHandle, resizeView, splitByDrag, waitPaneSelections } from './shared.mjs'

const panelWidths=()=>['.sidebar','main','#workspace-explorer'].map(sel=>document.querySelector(sel).getBoundingClientRect().width)
async function wideNavigation(t){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1440,900)
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('End')
  await waitFor(page,()=>document.querySelector('.sidebar-resizer').ariaValueNow==='560')
  return page
}
test('Painéis têm contornos separados e puxadores alinhados aos espaços',async t=>{
  const page=await activityWithSessions(t,2)
  // Os dois painéis de trabalho e as duas barras laterais precisam caber na janela.
  await resizeView(page,1920,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  const handles=await page.eval(()=>{
    const panels=[...document.querySelectorAll('.sidebar,.workspace-pane-content,.explorer')].map(el=>el.getBoundingClientRect())
    return ['.sidebar-resizer','.pane-divider','.explorer-resizer'].map((selector,i)=>{
      const handle=document.querySelector(selector)
      const left=panels[i].right,right=panels[i+1].left
      const {x,y,width,height}=handle.getBoundingClientRect()
      return {gap:right-left,centered:x+width/2===(left+right)/2,point:{x:x+width/2,y:y+height/2}}
    })
  })
  for(const {gap,centered} of handles){
    assert.equal(gap,4)
    assert.ok(centered)
  }
  const [left,main,right]=await page.eval(panelWidths)
  for(const {point} of [handles[0],handles[2]])await page.drag(point,{...point,x:point.x+24})
  await t.waitFor(async()=>assert.deepEqual(await page.eval(panelWidths),[left+24,main,right-24]))
})
for(const locale of ['pt-BR','en'])test('Dicas da barra de título acompanham as duas laterais em '+locale,async t=>{
  const page=await desktop(t,'scripted',{locale})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1280,760)
  for(const [selector,key,pt,en] of [
    ['[data-nav-toggle]','Mod+B','barra lateral esquerda','left sidebar'],
    ['[data-explorer-toggle]','Mod+Alt+B','barra lateral direita','right sidebar'],
  ]){
    for(const [step,expanded] of [true,false,true].entries()){
      await waitFor(page,(s,value)=>document.querySelector(s).ariaExpanded===String(value),selector,expanded)
      const label=locale==='en' ? (expanded?'Collapse ':'Show ')+en : (expanded?'Recolher ':'Mostrar ')+pt
      const actual=await page.eval(s=>{
        const button=document.querySelector(s)
        return [button.ariaLabel,button.title]
      },selector)
      const shortcut=process.platform==='darwin'?key.replace('Mod+Alt','Alt+Cmd').replace('Mod','Cmd'):key.replace('Mod','Ctrl')
      assert.deepEqual(actual,[label,label+' ('+shortcut+')'])
      if(step===0)await page.chord(key)
      if(step===1)await clickCenter(page,selector)
    }
  }
})

test('Restaurar layout reúne abas, mantém a seleção e recompõe as laterais por prioridade',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1600,800)
  await resizeHandle(page,'.sidebar-resizer',40)
  await resizeHandle(page,'.explorer-resizer',50)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  const selected=await page.eval(()=>document.querySelector('.workspace-tabs[data-focused=true] .workspace-tab[data-selected=true]').dataset.tabKey)
  const before=await t.waitFor(async()=>{
    const saved=await readTabs(page)
    assert.equal(saved.layout.focus,'primary')
    assert.equal(saved.selected,selected)
    return saved
  })
  await clickCenter(page,'[data-reset-layout]')
  await waitPaneSelections(page,'Sessão 1')
  await checkColumns(page,[448,834,300])
  await t.waitFor(async()=>{
    const saved=await readTabs(page)
    assert.deepEqual(saved.tabs,before.tabs)
    assert.equal(saved.selected,before.selected)
    assert.equal(saved.layout?.split,undefined)
  })
  await splitByDrag(page,'bottom')
  await waitFor(page,()=>document.querySelector('.pane-divider'))
  await resizeView(page,500,580)
  await waitFor(page,()=>document.querySelector('.shell[data-nav-collapsed]') && document.querySelector('[data-nav-toggle][aria-expanded=false]'))
  await page.eval(()=>document.querySelector('[data-nav-toggle]').focus())
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && document.activeElement.matches('#navigation-panel button'))
  await page.chord('Mod+Alt+0')
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  await t.waitFor(async()=>assert.equal((await readTabs(page)).layout?.split,undefined))
  for(const [width,expected] of [[500,[48,438,0]],[899,[48,837,0]],[900,[448,438,0]],[1203,[448,741,0]],[1204,[448,438,300]]]){
    await resizeView(page,width,580)
    await checkColumns(page,expected)
  }
  await clickCenter(page,'[data-nav-toggle]')
  await clickCenter(page,'[data-explorer-toggle]')
  await page.chord('Mod+Alt+0')
  await checkColumns(page,[448,438,300])
  await page.reload()
  await waitPaneSelections(page,'Sessão 1')
  await checkColumns(page,[448,438,300])
})

test('REV JAN-06 barra de título integra a marca e os dois painéis',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for(const width of [1280,700]){
    await resizeView(page,width,540)
    const state=await page.eval(()=>{
      const bar=document.querySelector('.window-titlebar')
      const buttons=[...bar.querySelectorAll('button')]
      const [reset,left,right]=buttons
      const rect=el=>el.getBoundingClientRect()
      const area=navigator.windowControlsOverlay?.getTitlebarAreaRect()
      const logo=bar.querySelector('.window-brand img')
      const icon=rect(document.querySelector('.activity-rail .icon'))
      const x=rect(logo).left+rect(logo).width/2
      const y=rect(logo).top+rect(logo).height/2
      return {
        title:bar.textContent.trim(),
        controls:buttons.map(button=>button.getAttribute('aria-controls')),
        staticLogo:!logo.closest('button,a,[role=button],[tabindex],[title]') && document.elementFromPoint(x,y)===bar,
        centered:Math.abs(y-rect(bar).height/2)<0.5 &&
          (!icon.width || Math.abs(x-(area?.x??0)-icon.left-icon.width/2)<=0.5),
        draggable:getComputedStyle(bar).appRegion==='drag' && buttons.every(button=>getComputedStyle(button).appRegion==='no-drag'),
        fits:rect(bar).bottom===rect(document.querySelector('.shell')).top && rect(reset).right<=rect(left).left && rect(left).right<=rect(right).left &&
          rect(right).right<=(area?.right || innerWidth) && document.documentElement.scrollHeight===innerHeight,
        duplicates:!!document.querySelector('.activity-rail img,.explorer-heading > button,.workspace-tabs > [aria-controls^=workspace-]'),
      }
    })
    assert.deepEqual(state,{title:'Mirai',controls:[null,'workspace-navigation','workspace-explorer'],staticLogo:true,centered:true,draggable:true,fits:true,duplicates:false})
  }
  await resizeView(page,1280,840)
  await page.eval(()=>document.querySelector('[data-nav-toggle]').focus())
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.sidebar-panel').hidden && document.activeElement.ariaExpanded==='false')
  await page.key('Enter')
  await waitFor(page,()=>!document.querySelector('.sidebar-panel').hidden)
  await page.chord('Tab')
  await waitFor(page,()=>document.activeElement.matches('[data-explorer-toggle]'))
  await appearance(page)
  await selectTheme(page,'light')
  assert.equal(await page.eval(()=>document.querySelector('.window-caption').textContent),'Mirai')
  assert.ok(await page.eval(()=>document.querySelector('[data-explorer-toggle]').disabled &&
    getComputedStyle(document.querySelector('.window-titlebar')).backgroundColor===getComputedStyle(document.querySelector('.shell')).backgroundColor))
  await clickCenter(page,'.window-brand img')
  assert.ok(await page.eval(()=>document.querySelector('.settings-detail')!==null))
})
test('Ícone da seção ativa alterna a lateral sem sair da página',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1280,840)
  const active='.activity-rail [aria-current=page]'
  const panel=expanded=>waitFor(page,value=>{
    const current=document.querySelector('.activity-rail [aria-current=page]')
    return current?.ariaExpanded===String(value) && current.getBoundingClientRect().width>0 &&
      document.getElementById(current.getAttribute('aria-controls')).hidden===!value &&
      document.querySelector('[data-nav-toggle]').ariaExpanded===String(value)
  },expanded)
  await clickCenter(page,'.nav-activity[data-current] [data-activity-manage]')
  await waitFor(page,()=>document.querySelector('.activity-management'))
  await clickCenter(page,active)
  await panel(false)
  await page.key('Enter')
  await panel(true)
  assert.ok(await page.eval(()=>!!document.querySelector('.activity-management')))
  await clickCenter(page,'[data-nav-toggle]')
  await panel(false)
  for(const label of ['Projetos','Arquivo','Configurações','Atividades']){
    const icon=`.activity-rail [aria-label="${label}"]`
    await clickCenter(page,icon)
    await panel(true)
    assert.ok(await page.eval(s=>document.querySelector(s).ariaCurrent==='page',icon))
    await clickCenter(page,icon)
    await panel(false)
  }
  await clickCenter(page,active)
  await panel(true)
  await resizeView(page,700,480)
  await waitFor(page,()=>document.querySelector('.shell[data-nav-collapsed]') && document.querySelector('[data-nav-toggle][aria-expanded=false]'))
  await page.eval(()=>document.querySelector('[data-nav-toggle]').focus())
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.shell.nav-open') && document.activeElement.matches('#navigation-panel button'))
  await clickCenter(page,active)
  await waitFor(page,()=>!document.querySelector('.shell.nav-open')&&document.activeElement.matches('[data-nav-toggle]'))
})
test('Trilho permanece acessível com os painéis flutuantes na janela mínima',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,500,480)
  const widths=await page.eval(panelWidths)
  assert.deepEqual(widths,[48,440,0])
  assert.deepEqual(await page.eval(()=>['.conversation-body','.chat-composer'].map(s=>document.querySelector(s).offsetWidth)),[438,414])
  const active='.activity-rail [aria-current=page]'
  const panel='#navigation-panel'
  await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').offsetWidth>0)
  for(const label of ['Atividades','Projetos','Arquivo','Configurações','Atividades']){
    const icon=`.activity-rail [aria-label="${label}"]`
    await clickCenter(page,icon)
    await waitFor(page,s=>document.querySelector(s).ariaExpanded==='true' && document.querySelector('#navigation-panel').offsetWidth>0,icon)
    assert.deepEqual(await page.eval(()=>['.sidebar','main','#navigation-panel'].map(s=>{
      const rect=document.querySelector(s).getBoundingClientRect()
      return [rect.left,rect.width]
    })),[[4,48],[56,440],[56,400]])
  }
  await page.key('Escape')
  await waitFor(page,s=>document.activeElement.matches(s),active)
  await page.key('Enter')
  await waitFor(page,s=>!document.querySelector(s).hidden,panel)
  await page.clickAt(480,220)
  await waitFor(page,s=>document.querySelector(s).hidden,panel)
  assert.deepEqual(await page.eval(panelWidths),widths)
})
test('REV JAN-01 explorador recolhe antes da navegação e restam 480 px para a conversa',async t=>{
  const page=await wideNavigation(t)
  for(const [width,height,side,explorer] of [[1440,900,608,300],[1130,580,608,0],[995,571,48,0],[782,542,48,0],[768,768,48,0],[700,480,48,0]]){
    await resizeView(page,width,height)
    const [nav,main,right]=await page.eval(panelWidths)
    assert.equal(nav,side);assert.equal(right,explorer);assert.ok(main>=480,`conversa de ${main}px em ${width}px`)
  }
  await resizeView(page,500,480)
  await captureReview(page,'janela-minima.png',[500,480])
})
test('REV JAN-02 cada painel abre com uma ação e Escape devolve o foco ao acionador',async t=>{
  const page=await wideNavigation(t)
  await resizeView(page,700,480)
  for(const [trigger,panel] of [['[data-nav-toggle]','#navigation-panel'],['[data-explorer-toggle]','#workspace-explorer']]){
    await page.eval(s=>document.querySelector(s).focus(),trigger)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s).contains(document.activeElement) && document.querySelector(s).getBoundingClientRect().width>0,panel)
    assert.deepEqual(await page.eval(selector=>{
      const top=s=>document.querySelector(s).getBoundingClientRect().top
      return [top(selector)-top('.workspace-tabs'),top('.drawer-backdrop')-top('.shell')]
    },panel),[0,0])
    await page.key('Escape')
    await waitFor(page,(s,p)=>document.activeElement.matches(s) && !document.querySelector(p).getClientRects().length,trigger,panel)
  }
})
test('REV JAN-03 ampliar restaura larguras e respeita o explorador ocultado manualmente',async t=>{
  const page=await wideNavigation(t)
  await page.eval(()=>document.querySelector('.explorer-resizer').focus())
  await page.chord('ArrowLeft')
  await waitFor(page,()=>document.querySelector('.explorer-resizer').ariaValueNow==='316')
  const initial=await page.eval(panelWidths)
  assert.deepEqual(initial,[608,500,316])
  await resizeView(page,700,480)
  await resizeView(page,1440,900)
  assert.deepEqual(await page.eval(panelWidths),initial)
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=true]').click())
  await waitFor(page,()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
  await resizeView(page,768,768)
  await resizeView(page,1440,900)
  assert.deepEqual(await page.eval(panelWidths),[608,820,0])
})

async function visibleTab(page,title,stage){
  try {await waitFor(page,title=>{
    const tab=document.querySelector('.workspace-tabs [role=tab][aria-selected=true]')
    const bounds=tab?.closest('.tab-strip').getBoundingClientRect()
    const label=tab?.querySelector('span').getBoundingClientRect()
    return tab?.textContent===title && Math.round(label.width)>=Math.min(80,tab.querySelector('span').scrollWidth)
      && label.left>=bounds.left-1 && label.right<=bounds.right+1
  },title)} catch(cause){
    const state=await page.eval(()=>{
      const tab=document.querySelector('.workspace-tabs [role=tab][aria-selected=true]')
      const rect=e=>{const r=e?.getBoundingClientRect();return r && [r.left,r.right,r.width]}
      const strip=tab?.closest('.tab-strip')
      return {title:tab?.textContent,tab:rect(tab),label:rect(tab?.querySelector('span')),labelScrollWidth:tab?.querySelector('span').scrollWidth,strip:rect(strip),
        scrollLeft:strip?.scrollLeft,focus:document.activeElement?.outerHTML.slice(0,200)}
    })
    throw new Error(`${stage} (${title}): ${JSON.stringify(state)}`,{cause})
  }
}
test('REV JAN-04 quarta aba identificável após criar selecionar renomear e redimensionar',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1440,900)
  const titles=[]
  for(let i=1;i<=4;i++){
    if(i>1)await newTab(page,'Nova sessão')
    const original='Sessão '+i
    await visibleTab(page,original,'criação')
    const title=`Projeto ${i} revisão das atividades e dos resultados da semana`
    await page.eval(name=>document.querySelector('button[aria-label="Renomear sessão '+name+'"]').click(),original)
    await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
    await page.type(title)
    await page.key('Enter')
    await visibleTab(page,title,'renomeação')
    titles.push(title)
  }
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  for(const [w,h] of [[995,571],[782,542],[768,768],[700,480]]){
    await resizeView(page,w,h)
    await visibleTab(page,titles[3],'resize '+w)
    assert.ok(await page.eval(()=>document.activeElement===document.querySelector('.composer-field textarea')))
  }
  await page.eval(()=>document.querySelector('.workspace-tabs [role=tab][aria-selected=true]').focus())
  await page.chord('Home')
  await visibleTab(page,titles[0],'Home')
  await page.chord('End')
  await visibleTab(page,titles[3],'End')
  const [x,y]=await page.eval(()=>{const r=document.querySelectorAll('.workspace-tabs [role=tab]')[2].getBoundingClientRect();return [r.right-8,r.top+r.height/2]})
  await page.clickAt(x,y)
  await visibleTab(page,titles[2],'clique')
  await resizeView(page,782,542)
  await page.eval(()=>document.querySelector('.workspace-tabs [role=tab][aria-selected=true]').focus())
  await page.chord('End')
  await visibleTab(page,titles[3],'End')
  await captureReview(page,'abas-estreitas.png',[782,542])
})
test('REV JAN-05 a 782 por 542 resposta compositor e ações de título cabem sem rolagem horizontal',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,782,542)
  await message(page,'AUTOR relatório de vendas')
  await waitFor(page,()=>document.querySelector('.assistant-author') && document.querySelector('.title-suggestion'))
  const geometry=()=> {
    const reply=[...document.querySelectorAll('.history-scroll p')].find(p=>p.textContent==='Resposta de relatório de vendas')
    const controls=[...document.querySelectorAll('.title-suggestion button'),document.querySelector('.composer-field textarea'),reply]
    const visible=controls.map(e=>{
      if(!e)return false
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
      return r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && e.contains(document.elementFromPoint(x,y))
    })
    return {visible,scroll:document.documentElement.scrollWidth-innerWidth}
  }
  assert.deepEqual(await page.eval(geometry),{visible:[true,true,true,true,true],scroll:0})
  await decideTitle(page,'Definir outro nome')
  await waitFor(page,()=>document.activeElement.matches('.title-suggestion input'))
  assert.deepEqual(await page.eval(geometry),{visible:[true,true,true,true],scroll:0})
})

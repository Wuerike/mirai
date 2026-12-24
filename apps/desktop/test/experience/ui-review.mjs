import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { clickCenter, clickTabLabel, packActivityPage, packCommand, projectEnvironment, projectRepository, resizeView, themeClick, waitPaneSelections, withStore } from './shared.mjs'

test('UI-REVIEW tema mantém seleção ao cancelar com Escape e Tab fecha menu bloqueado',async t=>{
  const page=await desktop(t)
  await page.resize([1200,800])
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await themeClick(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('[data-settings-page=appearance]'))
  await themeClick(page,'[data-settings-page=appearance]')
  await waitFor(page,()=>document.querySelector('select[data-preference=theme]'))
  await clickCenter(page,'select[data-preference=theme]')
  await waitFor(page,()=>document.querySelector('select[data-preference=theme]:open'))
  await page.chord('End')
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement.matches('select[data-preference=theme]:not(:open)'))
  assert.equal(await page.eval(()=>document.activeElement.value),'dark')
  await clickCenter(page,'.settings-page-menu button')
  await waitFor(page,()=>document.querySelector('.menu:popover-open button:disabled'))
  await page.chord('Tab')
  await waitFor(page,()=>!document.querySelector('.menu:popover-open'))
})

test('UI-REVIEW menu de atalhos mantém todas as opções na janela após abrir junto à borda',async t=>{
  const page=await desktop(t)
  await page.resize([700,480])
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await themeClick(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('[data-settings-page=shortcuts]'))
  await themeClick(page,'[data-settings-page=shortcuts]')
  await waitFor(page,()=>document.querySelector('.shortcut-actions'))
  const target=await page.eval(()=>{
    const buttons=[...document.querySelectorAll('button.shortcut-actions')]
    const r=buttons.map(b=>b.getBoundingClientRect()).filter(r=>r.top>0&&r.bottom<innerHeight-4).at(-1)
    return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]
  })
  await page.clickAt(...target)
  await waitFor(page,()=>document.activeElement.matches('.menu:popover-open button[role=menuitem]'))
  await page.chord('End')
  await waitFor(page,()=>document.activeElement===[...document.querySelectorAll('.menu:popover-open button:not(:disabled)')].at(-1))
  const options=()=>[...document.querySelectorAll('.menu:popover-open button')].map(button=>{
    const {left,top,right,bottom,width,height}=button.getBoundingClientRect()
    return {label:button.textContent,visible:width>0 && height>0 && left>=0 && top>=0 && right<=innerWidth && bottom<=innerHeight}
  })
  const initial=await page.eval(options)
  assert.ok(initial.length>0 && initial.every(button=>button.visible),JSON.stringify(initial))
  await resizeView(page,790,498)
  assert.deepEqual(await page.eval(options),initial)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.menu:popover-open'))
})

test('UI-REVIEW Arquivo mostra sua seção e conserva o formulário de atividade',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await themeClick(page,'[data-nav-add]')
  await waitFor(page,()=>document.querySelector('#activity-title'))
  await page.eval(()=>document.querySelector('#activity-title').focus())
  await page.type('Rascunho preservado')
  await themeClick(page,'[aria-label="Arquivo"]')
  await waitFor(page,()=>document.querySelector('main')?.innerText.includes('Nada arquivado'))
  await themeClick(page,'button[aria-label^="Atividades"]')
  await waitFor(page,()=>document.querySelector('#activity-title')?.getClientRects().length)
  assert.equal(await page.eval(()=>document.querySelector('#activity-title').value),'Rascunho preservado')
})

test('UI-REVIEW branch padrão devolve foco após salvar',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const path=await projectRepository(page,'Revisão',{branches:['review']})
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await waitFor(page,()=>document.querySelector('button[aria-label="Projetos"]'))
  await themeClick(page,'button[aria-label="Projetos"]')
  await waitFor(page,()=>document.querySelector('.sidebar-panel .nav-entry'))
  await themeClick(page,'.sidebar-panel .nav-entry')
  const trigger='.project-detail .choice-trigger'
  await waitFor(page,()=>document.querySelector('.project-detail [role=option][value=review]'))
  await page.eval(s=>document.querySelector(s).focus(),trigger)
  await page.chord('ArrowDown')
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input')&&document.querySelector('.choice-popup [data-active]')?.value==='main')
  await page.chord('End')
  await waitFor(page,()=>document.querySelector('.choice-popup [data-active]')?.value==='review')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s)?.value==='review'&&!document.querySelector(s).disabled,trigger)
  assert.ok(await page.eval(s=>document.activeElement===document.querySelector(s),trigger))
})

test('UI-REVIEW busca em conversa longa monta linhas só após consulta e preserva todos os resultados',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await withStore(page,store=>{
    const target=store.events(0).find(event=>event.kind==='session.opened').target
    for(let i=0;i<200;i++){
      store.append({target,operationId:crypto.randomUUID()},'chat.message',{role:'user',text:'Registro '+i,at:Date.now()})
      store.append({target,operationId:crypto.randomUUID()},'chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:'Resposta '+i,streaming:false,at:Date.now()})
    }
  })
  await page.reload()
  await waitFor(page,()=>document.querySelector('.timeline-row'))
  await page.eval(()=>document.querySelector('.workspace-pane-content').focus())
  await page.chord('Mod+F')
  await waitFor(page,()=>document.activeElement.matches('.content-find input'))
  assert.ok(await page.eval(()=>document.querySelectorAll('.timeline-row').length<50))
  await page.type('Registro')
  await waitFor(page,()=>document.querySelector('.content-find [role=status]')?.textContent==='1/200')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.content-find [role=status]')?.textContent==='2/200')
  await page.key('Escape')
  await waitFor(page,()=>document.querySelectorAll('.timeline-row').length<50)
})
test('Mermaid na conversa preserva o SVG durante redimensionamento',async t=>{
  const {page,origin}=await packActivityPage(t)
  const text='\x60\x60\x60mermaid\ngraph LR; A[Entrada]-->B[Processamento]-->C[Resultado]-->D[Validação]-->E[Publicação]\n\x60\x60\x60'
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:crypto.randomUUID(),provider:'claude',text,streaming:false,at:Date.now()}))
  await page.reload()
  await waitFor(page,()=>document.querySelector('.chat-markdown .mermaid-diagram svg'))
  await page.eval(()=>{window.initialGraph=document.querySelector('.mermaid-diagram svg')})
  const widths=[]
  for(const width of [1440,1204,1203,900,899,700,560,500,540,850,1204,1440]){
    await resizeView(page,width,720)
    widths.push(await page.eval(()=>{
      const svg=document.querySelector('.mermaid-diagram svg')
      const rect=svg.getBoundingClientRect()
      const frame=svg.parentElement.getBoundingClientRect()
      return [svg===window.initialGraph,rect.width,svg.clientWidth,Math.abs(rect.height-frame.height)]
    }))
  }
  assert.ok(widths.every(([same,w])=>same&&w>0),JSON.stringify(widths))
  assert.ok(widths[0][1]>widths[7][1])
  assert.ok(widths.every(([, ,internal,error])=>internal===widths[0][2] && error<1),JSON.stringify(widths))
  await clickCenter(page,'.mermaid-block button')
  await waitFor(page,()=>document.querySelector('.mermaid-block pre'))
  await clickCenter(page,'.mermaid-block button')
  await waitFor(page,()=>document.querySelector('.mermaid-frame svg'))
})

test('Mermaid na conversa reaproveita desenhos distintos ao voltar à aba',async t=>{
  const {page,origin}=await packActivityPage(t)
  const diagram='\x60\x60\x60mermaid\ngraph LR; A-->B\n\x60\x60\x60'
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:diagram+'\n\n'+diagram,streaming:false,at:Date.now()}))
  await page.reload()
  const ids=async()=>{
    await waitFor(page,()=>document.querySelectorAll('.mermaid-diagram svg').length===2)
    return page.eval(()=>Array.from(document.querySelectorAll('.mermaid-diagram svg'),svg=>svg.id))
  }
  const before=await ids()
  assert.notEqual(before[0],before[1])
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await page.eval(()=>{
    window.codeFlash=false
    window.graphObserver=new MutationObserver(()=>{
      if(document.querySelector('.mermaid-block pre'))window.codeFlash=true
    })
    window.graphObserver.observe(document.body,{childList:true,subtree:true})
  })
  await clickTabLabel(page,'Sessão 1')
  assert.deepEqual(await ids(),before)
  assert.equal(await page.eval(()=>{window.graphObserver.disconnect();return window.codeFlash}),false)
})

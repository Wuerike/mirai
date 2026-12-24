import { shortcuts as openShortcutSettings } from '../shortcuts.mjs'
import { tabKey } from '@mirai/contracts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { activityWithSessions, captureReview, chooseFromTabMenu, clickCenter, clickTabLabel, keyboardPanes, openRecorder, packCommand, paneBody, paneSelections, readTabs, resizeView, sessionTitle, splitByDrag, waitPaneSelections, withStore } from './shared.mjs'

const paneComposer=(id)=>paneBody(id)+' .composer-field textarea'

async function typeInPane(page,selector,text){
  await waitFor(page,selector=>document.querySelector(selector),selector)
  await clickCenter(page,selector)
  await page.type(text)
}

test('PACK-083 Navegação preserva texto por sessão',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1440,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await typeInPane(page,paneComposer('secondary'),'Rascunho da coluna direita')
  await typeInPane(page,paneComposer('primary'),'Rascunho da sessão 2')
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await page.eval((left,right)=>[document.querySelector(left).value,document.querySelector(right).value,document.activeElement.matches(left)],
    paneComposer('primary'),paneComposer('secondary')),['','Rascunho da coluna direita',true])
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await page.eval((left,right)=>[document.querySelector(left).value,document.querySelector(right).value],
    paneComposer('primary'),paneComposer('secondary')),['Rascunho da sessão 2','Rascunho da coluna direita'])
})

test('PACK-099 Salvar fechar e enviar atingem só o destino',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1440,900)
  const {tabs:[leftSession,rightSession]}=await readTabs(page)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  for(const group of ['primary','secondary']){
    await chooseFromTabMenu(page,'Novo arquivo',`.workspace-tabs[data-pane="${group}"]`)
    await waitFor(page,selector=>document.querySelector(selector),paneBody(group)+' .file-view .monaco-editor')
  }
  const [leftTitle,rightTitle]=await paneSelections(page)
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.filter(tab=>tab.kind==='file').length,2),{timeout:8000})
  const {tabs}=await readTabs(page)
  const [leftFile,rightFile]=tabs.filter(tab=>tab.kind==='file')
  await typeInPane(page,paneBody('primary')+' .view-lines','Documento da esquerda')
  await typeInPane(page,paneBody('secondary')+' .view-lines','Documento da direita')
  await waitFor(page,()=>[...document.querySelectorAll('.file-status [role=status]')].filter(status=>status.textContent==='Não salvo').length===2)

  // A aba selecionada continua sendo o destino de Ctrl+S com o foco na sua barra.
  await clickTabLabel(page,rightTitle)
  await page.chord('Mod+S')
  const contents=async()=>{
    const files=await Promise.all([leftFile,rightFile].map(file=>packCommand(page,'files.read',file.target,{path:file.path})))
    return files.map(file=>file.content)
  }
  await t.waitFor(async()=>assert.deepEqual(await contents(),['','Documento da direita']),{timeout:8000})
  await waitFor(page,selector=>document.querySelector(selector+' .file-status [role=status]')?.textContent==='',paneBody('secondary'))
  await page.chord('Mod+W')
  await waitPaneSelections(page,leftTitle,'Sessão 2')
  assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[leftSession,leftFile,rightSession].map(tabKey)),{timeout:8000})
  assert.deepEqual(await contents(),['','Documento da direita'])

  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await typeInPane(page,paneComposer('primary'),'Texto que fica à esquerda')
  await typeInPane(page,paneComposer('secondary'),'Mensagem enviada à direita')
  await page.key('Enter')
  await waitFor(page,selector=>document.querySelector(selector+' .user-bubble')?.textContent==='Mensagem enviada à direita',paneBody('secondary'))
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,paneComposer('primary')),'Texto que fica à esquerda')
  await withStore(page,store=>t.waitFor(()=>{
    const messages=store.events(0).filter(event=>event.kind==='chat.message' && event.payload.role==='user')
    assert.deepEqual(messages.map(event=>[event.target.sessionId,event.payload.text]),[[rightSession.target.sessionId,'Mensagem enviada à direita']])
  },{timeout:8000}))
  assert.equal((await packCommand(page,'draft.read',leftFile.target,{path:leftFile.path})).content,'Documento da esquerda')
})

test('Tab e Shift Tab mantêm o foco sem impedir sugestões e indentação',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await clickCenter(page,'.composer-field textarea')
  for(const combo of ['Tab','Shift+Tab']){
    await page.chord(combo)
    assert.ok(await page.eval(()=>document.activeElement.matches('.composer-field textarea')))
  }
  await page.type('/cat')
  await waitFor(page,()=>document.querySelector('.composer-menu [role=option] strong')?.textContent==='/catalogo-claude')
  await page.chord('ArrowUp')
  await page.chord('ArrowDown')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/cat')
  await page.chord('Tab')
  await waitFor(page,()=>document.querySelector('.composer-field textarea').value==='/catalogo-claude ')
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor [role=textbox]'))
  await page.eval(()=>document.querySelector('.code-editor .monaco-editor [role=textbox]').focus())
  await page.chord('Tab')
  await page.type('abc')
  await waitFor(page,()=>/^\s+abc/.test(document.querySelector('.code-editor .view-line')?.textContent))
})

test('PACK-093 Ctrl Tab e inverso circulam no grupo em foco',async t=>{
  const {page}=await keyboardPanes(t,[2,1,3],[5,4])
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 4')
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 5')
  await clickCenter(page,paneComposer('primary'))
  for(const name of ['Sessão 1','Sessão 3','Sessão 2']){
    await page.chord('Ctrl+Tab')
    await waitPaneSelections(page,name,'Sessão 5')
  }
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 3','Sessão 5')
  await page.eval(()=>document.querySelector('.workspace-tabs[data-pane=primary] [aria-selected=true]').focus())
  await page.chord('ArrowRight')
  await waitPaneSelections(page,'Sessão 2','Sessão 5')
  assert.deepEqual(await page.eval(()=>[document.activeElement.getAttribute('role'),
    document.activeElement.matches(':focus-visible'),getComputedStyle(document.activeElement).outlineStyle]),['tab',true,'solid'])
})

test('PACK-094 Atalhos de vizinhança por plataforma',async t=>{
  await t.test('Navegação e fechamento de aba no editor e no terminal',async t=>{
    const {page}=await keyboardPanes(t,[1,2],[3])
    await resizeView(page,1440,900)
    await chooseFromTabMenu(page,'Novo arquivo','.workspace-tabs[data-pane="primary"]')
    const editor=paneBody('primary')+' .view-lines'
    await typeInPane(page,editor,'Edição durante a navegação')
    await waitFor(page,selector=>document.querySelector(selector+' .file-status [role=status]')?.textContent==='Não salvo',paneBody('primary'))
    const [fileTitle]=await paneSelections(page)
    await page.chord('Ctrl+PageDown')
    await waitPaneSelections(page,'Sessão 1','Sessão 3')
    await page.chord('Ctrl+PageUp')
    await waitPaneSelections(page,fileTitle,'Sessão 3')
    await waitFor(page,selector=>document.querySelector(selector)?.textContent.replace(/\s/g,' ').includes('Edição durante a navegação'),editor)
    await chooseFromTabMenu(page,'Novo terminal','.workspace-tabs[data-pane="secondary"]')
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
    const [,terminalTitle]=await paneSelections(page)
    await clickCenter(page,'.terminal-host .xterm')
    await waitFor(page,()=>document.activeElement.closest('.xterm'))
    await page.chord('Ctrl+PageDown')
    assert.deepEqual(await paneSelections(page),[fileTitle,terminalTitle])
    for(const chord of ['Ctrl+Tab','Ctrl+Shift+Tab']){
      await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
      await page.chord(chord)
      await waitPaneSelections(page,fileTitle,'Sessão 3')
      await page.chord(chord)
      await waitPaneSelections(page,fileTitle,terminalTitle)
      await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
    }
    const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
    await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
    await page.chord('Mod+W')
    await waitPaneSelections(page,fileTitle,'Sessão 3')
    await t.waitFor(async()=>assert.ok(!(await readTabs(page)).tabs.some(tab=>tab.kind==='terminal')))
    assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
  })
  await t.test('Command Option com setas e Command com números no perfil Mac',async t=>{
    const {page}=await keyboardPanes(t,[1,2,3],[4],{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    await clickCenter(page,paneComposer('primary'))
    await page.chord('Ctrl+PageDown')
    assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 4'])
    await page.chord('Cmd+Alt+ArrowLeft')
    await waitPaneSelections(page,'Sessão 3','Sessão 4')
    await page.chord('Cmd+Alt+ArrowRight')
    await waitPaneSelections(page,'Sessão 1','Sessão 4')
    await page.chord('Cmd+2')
    await waitPaneSelections(page,'Sessão 2','Sessão 4')
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 3','Sessão 4')
  })
})

test('PACK-095 Posições um a oito respeitam o grupo em foco',async t=>{
  const order=[8,7,6,5,4,3,2,1]
  const {page}=await keyboardPanes(t,order,[9])
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 7','Sessão 9')
  for(const [index,number] of order.entries()){
    await page.chord('Ctrl+'+(index+1))
    await waitPaneSelections(page,sessionTitle(number),'Sessão 9')
  }
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+8')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 9'])
  await t.test('Cmd+1 a Cmd+8 nas duas colunas, posição ausente e terminal com foco',async t=>{
    const right=[16,15,14,13,12,11,10,9]
    const {page}=await keyboardPanes(t,order,right,{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    let selected=['Sessão 8','Sessão 16']
    for(const [index,numbers] of [order,right].entries()){
      await clickCenter(page,paneComposer(index===0?'primary':'secondary'))
      await page.chord('Ctrl+Tab')
      selected[index]=sessionTitle(numbers[1])
      await waitPaneSelections(page,...selected)
      for(const [position,number] of numbers.entries()){
        await page.chord('Cmd+'+(position+1))
        selected[index]=sessionTitle(number)
        await waitPaneSelections(page,...selected)
      }
    }
    await clickCenter(page,'.workspace-tabs[data-pane="secondary"] [data-selected=true] .tab-close')
    await waitPaneSelections(page,'Sessão 1','Sessão 10')
    await clickCenter(page,paneComposer('secondary'))
    await page.chord('Cmd+8')
    assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 10'])
    await chooseFromTabMenu(page,'Novo terminal','.workspace-tabs[data-pane="secondary"]')
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>') && document.activeElement.closest('.xterm'))
    const terminal=await paneSelections(page)
    await page.chord('Cmd+1')
    assert.deepEqual(await paneSelections(page),terminal)
  })
})

test('PACK-096 Nove seleciona a última aba',async t=>{
  const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11])
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+9')
  await waitPaneSelections(page,'Sessão 10','Sessão 11')
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+9')
  assert.deepEqual(await paneSelections(page),['Sessão 10','Sessão 11'])
  await t.test('Cmd+9 seleciona a última aba das duas colunas com mais de nove posições',async t=>{
    const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11,12,13,14,15,16,17,18,19,20],{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    await clickCenter(page,paneComposer('primary'))
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 10','Sessão 11')
    await clickCenter(page,paneComposer('secondary'))
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 10','Sessão 20')
  })
})

test('PACK-097 Barra revela a aba sem deslocar o chat',async t=>{
  const title=number=>`Sessão ${number} · Notas detalhadas da revisão do projeto`
  const {page,sessions:[session]}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11],{title})
  await resizeView(page,944,480)
  await withStore(page,store=>{
    for(let index=1;index<=56;index++)store.append({target:session.target,operationId:crypto.randomUUID()},'chat.item',{
      kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:`Nota ${index} da revisão. Compare as fontes e registre a decisão.`,streaming:false,at:Date.now(),
    })
  })
  const history=paneBody('primary')+' .history-scroll'
  await waitFor(page,selector=>document.querySelector(selector)?.scrollTop>900,history)
  await clickCenter(page,paneComposer('primary'))
  const point=await page.eval(selector=>{
    const bounds=document.querySelector(selector).getBoundingClientRect()
    return [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },history)
  await page.wheel(...point,0,-550)
  await waitFor(page,selector=>{
    const area=document.querySelector(selector)
    return area.scrollTop>20 && area.scrollHeight-area.clientHeight-area.scrollTop>250
  },history)
  const before=await page.eval(selector=>document.querySelector(selector).scrollTop,history)
  const lastVisible=()=>page.eval(title=>{
    const strip=document.querySelector('.workspace-tabs[data-pane="primary"] .tab-strip')
    const tab=[...strip.querySelectorAll('[role=tab]')].find(el=>el.textContent===title)
    const a=tab.getBoundingClientRect(),b=strip.getBoundingClientRect()
    return a.left>=b.left-1&&a.right<=b.right+1
  },title(10))
  assert.equal(await lastVisible(),false)
  await page.chord('Ctrl+9')
  await waitPaneSelections(page,title(10),title(11))
  await t.waitFor(async()=>assert.equal(await lastVisible(),true),{timeout:8000})
  await page.chord('Ctrl+1')
  await waitPaneSelections(page,title(1),title(11))
  await waitFor(page,(selector,before)=>Math.abs(document.querySelector(selector).scrollTop-before)<=2,history,before)
})

test('Lista de abas fecha em segundo plano e protege edições no painel de origem',async t=>{
  const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11])
  await resizeView(page,1200,760)
  const pane='.workspace-tabs[data-pane="primary"]'
  const trigger=pane+' .tab-viewport .menu-trigger'
  const menu=pane+' .hidden-tabs:popover-open'
  await waitFor(page,s=>document.querySelector(s),trigger)
  assert.equal(await page.eval(()=>!!document.querySelector('[data-pane="secondary"] .tab-viewport .menu-trigger')),false)
  await clickCenter(page,trigger)
  const first=menu+' .tab-menu-row > button:last-child'
  await waitFor(page,s=>document.querySelector(s),first)
  const label=await page.eval(s=>document.querySelector(s).getAttribute('aria-label'),first)
  await clickCenter(page,first)
  await waitFor(page,(s,label)=>document.querySelector(s)&&document.querySelector(s).getAttribute('aria-label')!==label,first,label)
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
  await page.key('Escape')
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .view-lines'))
  await clickCenter(page,'.file-view .view-lines')
  await page.type('Edição pendente')
  await waitFor(page,s=>document.querySelector(s+' .workspace-tab[data-dirty]'),pane)
  await page.chord('Ctrl+1')
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
  await clickCenter(page,trigger)
  const dirty=menu+' button[aria-label^="Fechar aba não salva "]'
  await waitFor(page,s=>document.querySelector(s),dirty)
  await page.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),dirty)
  await captureReview(page,'lista-de-abas.png',[1200,760])
  await clickCenter(page,dirty)
  await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog[open]'))
  assert.ok(await page.eval(s=>!!document.querySelector(s+' .workspace-tab[data-dirty]'),pane))
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
})

test('PACK Navegação remapeada respeita a captura e a composição',async t=>{
  const {page}=await keyboardPanes(t,[1,2],[3])
  await openShortcutSettings(page)
  await openRecorder(page,'app.tabPrevious')
  await page.chord('Ctrl+Tab')
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+Tab')
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Próxima aba/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog'))
  await openRecorder(page,'app.tabNext')
  await page.chord('Ctrl+Alt+F11')
  await clickCenter(page,'[data-apply-key]')
  await waitFor(page,()=>!document.querySelector('dialog'))
  await page.restart()
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+Tab')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
  assert.deepEqual(await page.eval(()=>{
    const event=new KeyboardEvent('keydown',{key:'F11',code:'F11',ctrlKey:true,altKey:true,isComposing:true,bubbles:true,cancelable:true})
    return [event.isComposing,document.activeElement.dispatchEvent(event)]
  }),[true,true])
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
  await page.chord('Ctrl+Alt+F11')
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
})

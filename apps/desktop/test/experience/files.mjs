import assert from 'node:assert/strict'
import { mkdir, rename, rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { scrollEditor, waitFor } from '../harness.mjs'
import { activityWithSessions, clickCenter, clickDraftEntry, clickTabLabel, draftTestPage, draftsTree, packCommand, paneSelections, replaceDraft, resizeView, showDrafts, waitDraftEntries, waitFileText, waitPaneSelections } from './shared.mjs'

test('PACK-043 Árvore acompanha criação renomeação e remoção',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const nested=join(root,'pasta','interna')
  await mkdir(nested,{recursive:true})
  await writeFile(join(nested,'estavel.txt'),'selecionado')
  await showDrafts(page)
  await clickDraftEntry(page,'pasta')
  await clickDraftEntry(page,'interna')
  await clickDraftEntry(page,'estavel.txt')
  const rootFile=join(root,'raiz.txt'), innerFile=join(nested,'dentro.txt')
  await Promise.all([writeFile(rootFile,'início'),writeFile(innerFile,'início')])
  await waitDraftEntries(page,['raiz.txt','dentro.txt','estavel.txt'])
  const rootRenamed=join(root,'raiz-renomeada.txt'), innerRenamed=join(nested,'dentro-renomeado.txt')
  await Promise.all([rename(rootFile,rootRenamed),rename(innerFile,innerRenamed)])
  await waitDraftEntries(page,['raiz-renomeada.txt','dentro-renomeado.txt'],['raiz.txt','dentro.txt'])
  await Promise.all([removeFile(rootRenamed),removeFile(innerRenamed)])
  await waitDraftEntries(page,['estavel.txt'],['raiz-renomeada.txt','dentro-renomeado.txt'])
  assert.deepEqual(await page.eval(selector=>[...document.querySelectorAll(selector+' [aria-expanded=true] .tree-name')]
    .map(node=>node.textContent),draftsTree),['pasta','interna'])
  assert.equal(await page.eval(selector=>document.querySelector(selector+' [aria-selected=true] .tree-name')?.textContent,draftsTree),'estavel.txt')
})

test('PACK árvore oculta libera observação e recupera a pasta expandida ao voltar',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await mkdir(join(root,'pasta'))
  await writeFile(join(root,'pasta','antes.txt'),'estado anterior')
  await page.fileRequests('start')
  await showDrafts(page)
  await clickDraftEntry(page,'pasta')
  await waitDraftEntries(page,['antes.txt'])
  await t.waitFor(async()=>assert.ok((await page.fileRequests()).some(r=>r.action==='files.watch' && r.payload.dirs.includes('pasta'))),{timeout:8000})
  await clickCenter(page,'button[data-explorer-toggle][aria-expanded=true]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').hidden)
  await t.waitFor(async()=>assert.deepEqual((await page.fileRequests()).filter(r=>r.action==='files.watch').at(-1)?.payload.dirs,[]),{timeout:8000})
  const before=await page.fileRequests()
  await rename(join(root,'pasta','antes.txt'),join(root,'pasta','depois.txt'))
  await new Promise(resolve=>setTimeout(resolve,1200))
  assert.deepEqual(await page.fileRequests(),before)
  await showDrafts(page)
  await waitDraftEntries(page,['depois.txt'],['antes.txt'])
  assert.deepEqual(await page.eval(selector=>[...document.querySelectorAll(selector+' [aria-expanded=true] .tree-name')]
    .map(node=>node.textContent),draftsTree),['pasta'])
})

test('Abas de arquivo recuperam a rolagem no Markdown renderizado, raw e código',async t=>{
  const lines=Array.from({length:200},(_,i)=>'Linha '+i+' do documento')
  const {page}=await draftTestPage(t,{'longo.md':lines.join('\n\n'),'dados.ts':lines.map(line=>'// '+line).join('\n')})
  const markdown='.md-scroll'
  const editor='.file-view .monaco-scrollable-element.editor-scrollable'
  function offset(selector){
    const el=document.querySelector(selector)
    if(!el)return undefined
    if(!el.classList.contains('editor-scrollable'))return el.scrollTop
    return parseFloat(el.querySelector('.scrollbar.vertical .slider')?.style.top ?? '')
  }
  async function setScroll(selector,top){
    if(selector===editor){
      await scrollEditor(page,selector,top)
    }else{
      await waitFor(page,selector=>document.querySelector(selector)?.scrollHeight>1200,selector)
      await page.eval((selector,top)=>document.querySelector(selector).scrollTop=top,selector,top)
    }
    const saved=await page.eval(offset,selector)
    assert.ok(saved>0,`Rolagem em ${selector}: ${saved}`)
    return saved
  }
  async function restore(name,selector,saved){
    await clickTabLabel(page,'Sessão 1')
    await clickTabLabel(page,name)
    await t.waitFor(async()=>assert.equal(await page.eval(offset,selector),saved))
  }
  await clickDraftEntry(page,'longo.md')
  const richOffset=await setScroll(markdown,860)
  await restore('longo.md',markdown,richOffset)
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,selector=>document.querySelector(selector),editor)
  const rawOffset=await setScroll(editor,570)
  await restore('longo.md',editor,rawOffset)
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,(selector,offset)=>document.querySelector(selector)?.scrollTop===offset,markdown,richOffset)
  await clickDraftEntry(page,'dados.ts')
  const codeOffset=await setScroll(editor,920)
  await restore('dados.ts',editor,codeOffset)
  await page.chord('Mod+W')
  await waitFor(page,()=>![...document.querySelectorAll('.workspace-tab [role=tab]')].some(tab=>tab.textContent==='dados.ts'))
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'dados.ts')
  await t.waitFor(async()=>assert.equal(await page.eval(offset,editor),0))
})

test('Imagem, consulta e prévia HTML recuperam a posição da aba aberta',async t=>{
  const {page}=await draftTestPage(t,{
    'imagem.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="2200"><rect width="2000" height="2200" fill="#468"/></svg>',
    'tabela.csv':'id,nome\n'+Array.from({length:300},(_,i)=>i+',linha '+i).join('\n'),
    'pagina.html':`<body style="height:3000px"><p>Conteúdo longo</p>
      <script>addEventListener('message', event => {
        if (event.source === parent && event.data?.testScroll) scrollTo(0,event.data.testScroll)
      })</script></body>`,
  })
  async function switchBack(name) {
    await clickTabLabel(page,'Sessão 1')
    await clickTabLabel(page,name)
  }
  await clickDraftEntry(page,'imagem.svg')
  await waitFor(page,()=>document.querySelector('.image-frame img')?.naturalHeight===2200)
  await clickCenter(page,'.image-frame')
  await waitFor(page,()=>document.querySelector('.image-view[data-actual]')?.scrollHeight>1800)
  await page.eval(()=>document.querySelector('.image-view').scrollTo(130,400))
  await waitFor(page,()=>document.querySelector('.image-view')?.scrollTop===400)
  await switchBack('imagem.svg')
  await waitFor(page,()=>document.querySelector('.image-view[data-actual]')?.scrollTop===400 &&
    document.querySelector('.image-view').scrollLeft===130)
  await clickDraftEntry(page,'tabela.csv')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollHeight>1800)
  await clickCenter(page,'.data-bar .segmented button:last-child')
  await waitFor(page,()=>document.querySelector('.data-schema'))
  await clickCenter(page,'.data-bar .segmented button:first-of-type')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollHeight>1800)
  await page.eval(()=>document.querySelector('.data-grid').scrollTop=600)
  await switchBack('tabela.csv')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollTop===600)
  await page.eval(()=>{
    addEventListener('message',event=>{
      if(event.source===document.querySelector('.html-preview')?.contentWindow && event.data?.position)
        window.htmlPreviewScroll=event.data.position[1]
    })
  })
  await clickDraftEntry(page,'pagina.html')
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,()=>window.htmlPreviewScroll===0)
  await page.eval(()=>document.querySelector('.file-view .html-preview').contentWindow.postMessage({testScroll:600},'*'))
  await waitFor(page,()=>window.htmlPreviewScroll===600)
  await page.eval(()=>{window.htmlPreviewScroll=undefined})
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'pagina.html')
  await waitFor(page,()=>window.htmlPreviewScroll===600)
})

test('Preview de Markdown permite editar Mermaid e mostra o código de diagramas inválidos',async t=>{
  const name='fluxo.md'
  const {page}=await draftTestPage(t,{[name]:'```mermaid\ngraph TD; A-->B\n```\n\nFim'})
  await clickDraftEntry(page,name)
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg'))
  const diagramId=()=>page.eval(()=>document.querySelector('.md-document .mermaid-diagram svg').id)
  const original=await diagramId()
  await clickCenter(page,'.md-document .mermaid-diagram')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg'))
  assert.equal(await diagramId(),original)
  await clickCenter(page,'.md-document .mermaid-diagram')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await page.chord('End')
  await page.type('C')
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg')?.textContent.includes('BC'))
  await clickCenter(page,'.md-document .mermaid-block button')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await page.chord('Home')
  await page.type('!!!')
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document [role=alert]'))
  assert.equal(await page.eval(()=>document.querySelector('.md-document pre').innerText),'!!!graph TD; A-->BC')
})

test('PACK-044 Substituição externa atualiza aba sem trocar modo',async t=>{
  const name='guia.md'
  const {page,root}=await draftTestPage(t,{[name]:'# Guia original\n\nPrimeiro parágrafo.'})
  await clickDraftEntry(page,name)
  await waitFor(page,()=>document.querySelector('.md-document h1')?.textContent==='Guia original')
  await clickCenter(page,'.md-document h1')
  const mode=await page.eval(()=>document.querySelector('.file-views [aria-pressed=true]').textContent)
  await replaceDraft(join(root,name),'# Guia revisado\n\nParágrafo atualizado.')
  await waitFor(page,()=>document.querySelector('.md-document h1')?.textContent==='Guia revisado' &&
    document.querySelector('.md-document p')?.textContent==='Parágrafo atualizado.')
  assert.equal(await page.eval(()=>document.querySelector('.file-views [aria-pressed=true]').textContent),mode)
  assert.equal(await page.eval(()=>document.activeElement===document.querySelector('.md-document')),true)
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'')
  assert.deepEqual(await paneSelections(page),[name])
})

test('PACK-051 Mudança notificada chega dentro de dois segundos',async t=>{
  const name='visivel.txt'
  const {page,root}=await draftTestPage(t,{[name]:'original\r\nrepetido\r\n'})
  await page.fileRequests('trace')
  await clickDraftEntry(page,name)
  await waitFileText(page,'original')
  const watches=entries=>entries.filter(r=>r.action==='files.watch' && r.target.workspaceId===page.scope.workspaceId)
  const baseline=await t.waitFor(async()=>{
    const requests=watches(await page.fileRequests())
    const entry=requests.findLast(r=>r.reply?.versions?.files.some(([path])=>path===name) &&
      r.reply.versions.directories.some(([path])=>path==='') && r.payload.reconcile===true)
    assert.ok(entry,'A observação de Rascunhos e do arquivo aberto já está instalada')
    return entry
  },{timeout:8000})
  const initial=baseline.reply.versions
  const [updated,created]=await Promise.all([
    replaceDraft(join(root,name),'alterado\nfim\n'),
    writeFile(join(root,'nova-entrada.txt'),'outra sessão').then(()=>performance.now()),
  ])
  await Promise.all([waitFileText(page,'alterado'),waitDraftEntries(page,['nova-entrada.txt'])])
  const elapsed=performance.now()-Math.min(updated,created)
  assert.ok(elapsed<=2_000,'Arquivo ativo e árvore atualizados após '+Math.round(elapsed)+' ms')
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'')
  const requests=(await page.fileRequests()).filter(r=>r.sent>baseline.received && r.target.workspaceId===page.scope.workspaceId)
  const notifications=watches(requests)
  assert.ok(notifications.length>0)
  for(const reply of notifications){
    assert.equal(reply.payload.reconcile,false,'reconciliação fora da janela de notificação')
    assert.equal(reply.payload.generation,baseline.reply.generation)
    if(reply.reply){
      assert.equal(reply.reply.generation,baseline.reply.generation)
      assert.equal(reply.reply.reset,undefined)
    }
  }
  const changedItems=[
    ['directories','','files.list',reply=>reply.entries.some(entry=>entry.name==='nova-entrada.txt')],
    ['files',name,'draft.read',reply=>reply.content==='alterado\nfim\n'],
  ]
  for(const [kind,path,action,reflectsWrite] of changedItems){
    const previous=new Map(initial[kind]).get(path)
    const read=requests.find(r=>r.action===action && (r.payload.path ?? '')===path && r.reply && reflectsWrite(r.reply))
    assert.ok(read?.sent,`Resposta da leitura de ${path} contém a mudança`)
    const notification=notifications.findLast(r=>r.received<read.sent && r.reply?.changed.includes('') &&
      r.reply.cursor>r.payload.cursor && r.reply.versions[kind].some(([notified,version])=>notified===path && version!==previous))
    assert.ok(notification?.received,`Resposta de cursor notificou ${kind} ${path}`)
  }
  const finalText=await page.eval(()=>[...document.querySelectorAll('.file-view .view-line')].map(line=>line.textContent.trim()))
  assert.deepEqual(finalText.filter(Boolean),['alterado','fim'])
  t.diagnostic('Arquivo e árvore atualizados em '+Math.round(elapsed)+' ms por notificação')
})

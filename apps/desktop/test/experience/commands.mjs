import assert from 'node:assert/strict'
import { readFile, rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activeSessionFixture, clickAgentControl, clickCenter, commandFixture, commandItem, packCommand, packOpenSession, packSelectAccess, packWaitAccess, transport, visibleTranscript, withStore } from './shared.mjs'

const slashMenu='.composer-menu[aria-label="Comandos"]'
const slashLabels=page=>page.eval(s=>[...document.querySelectorAll(s+' [role=option] strong')].map(el=>el.textContent),slashMenu)

async function invokeSlashMenu(page){
  await clickCenter(page,'.composer-field textarea')
  await page.chord('Mod+A')
  await page.chord('Backspace')
  await page.type('/')
  await waitFor(page,s=>document.querySelector(s),slashMenu)
}

test('CMD-01 lista comandos do contexto atual',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:second}=await packCommand(page,'session.create',page.scope,{provider:'claude',accessMode:'full-access'})
  const {target:third}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'full-access'})
  await packCommand(page,'session.rename',second,{title:'Outra sessão Claude'})
  await packCommand(page,'session.rename',third,{title:'Sessão Codex'})
  const connect=async target=>(await packCommand(page,'chat.commands',target,{connect:true})).context.threadId
  const seed=async(agent,thread,mode,...names)=>writeFile(join(page.dir,`native-commands-${agent}-${thread}-${mode}`),
    JSON.stringify(names.map(name=>commandItem(name))))
  const firstThread=await connect(origin)
  await seed('claude',firstThread,'full-access','analisar','compact')
  await seed('claude',firstThread,'ask-for-approval','verificar')
  await seed('claude',await connect(second),'full-access','revisar-segunda')
  await seed('codex',await connect(third),'full-access','inspecionar-codex','plan','compact','goal','rename','logout')

  async function expectCommands(...names){
    await invokeSlashMenu(page)
    await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),names.map(name=>'/'+name)))
    await page.key('Escape')
  }
  await expectCommands('analisar','compact')
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await expectCommands('verificar')
  await packOpenSession(page,'Outra sessão Claude')
  await expectCommands('revisar-segunda')
  await packOpenSession(page,'Sessão Codex')
  const hold=join(page.dir,'native-command-hold-codex')
  await writeFile(hold,'')
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=status]')?.textContent==='Carregando…',slashMenu)
  assert.deepEqual(await slashLabels(page),['/mcp','/skills','/status'])
  assert.equal(await page.eval(s=>document.querySelector(s+' [role=status]').previousElementSibling.querySelector('strong').textContent,slashMenu),'/status')
  await removeFile(hold)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/mcp','/skills','/status','/inspecionar-codex']))
  assert.equal(await page.eval(s=>!!document.querySelector(s+' [role=status]'),slashMenu),false)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] small')].map(el=>el.textContent),slashMenu),[
    'Gerenciar conexões e ferramentas da sessão','Procurar e inserir uma skill','Ver sessão, contexto e limites',
  ])
  await page.key('Escape')
  await page.type('compact')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.chat-composer .composer-error')?.textContent.includes('não está disponível'))
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/compact')
})

test('CODEX-COMPOSER navega skills e abre os painéis sem criar mensagens',async t=>{
  const {page}=await activeSessionFixture(t)
  const {target}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'full-access'})
  await packCommand(page,'session.rename',target,{title:'Painéis Codex'})
  await writeFile(join(page.dir,'codex-composer-skills'),JSON.stringify([
    {name:'qa',path:'/fixture/qa/SKILL.md',scope:'repo',description:'Verificar o projeto'},
    {name:'design-review',path:'/fixture/design-review/SKILL.md',scope:'user',description:'Revisar a interface'},
  ]))
  await packOpenSession(page,'Painéis Codex')
  const composer='.composer-field textarea'
  await clickCenter(page,composer)
  await page.type('/skills')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skills input[type=search]')===document.activeElement)
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills header small')?.textContent),'Procurar e inserir uma skill')
  await waitFor(page,()=>document.querySelectorAll('.codex-skills [role=option]').length===2)
  const originIcons=await page.eval(()=>Object.fromEntries([...document.querySelectorAll('.codex-skills .codex-list button')].map(row=>{
    const icon=row.querySelector('strong [role=img]')
    return [icon.getAttribute('aria-label'),icon.querySelector('path').getAttribute('d')]
  })))
  assert.deepEqual(Object.keys(originIcons),['Projeto','Pessoal'])
  assert.notEqual(originIcons.Projeto,originIcons.Pessoal)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  assert.deepEqual(await page.eval(()=>Object.fromEntries([...document.querySelectorAll('.codex-skill-origins [role=option]')]
    .filter(option=>['Projeto','Pessoal'].includes(option.textContent))
    .map(option=>[option.textContent,option.querySelector('path').getAttribute('d')]))),originIcons)
  await page.chord('ArrowDown')
  await page.chord('ArrowDown')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skill-origin-filter')?.getAttribute('aria-label').endsWith('Pessoal'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.codex-skills .codex-list strong')].map(item=>item.textContent)),['design-review'])
  assert.equal(await page.eval(()=>document.querySelector('.codex-skill-origin-filter path').getAttribute('d')),originIcons.Pessoal)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.codex-skill-origins:popover-open'))
  assert.equal(await page.eval(()=>!!document.querySelector('.codex-skills')),true)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  await page.chord('Home')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelectorAll('.codex-skills .codex-list [role=option]').length===2)
  await clickCenter(page,'.codex-skills input[type=search]')
  await page.chord('ArrowDown')
  await page.chord('ArrowDown')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skills .codex-detail h3')?.textContent==='design-review')
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills .codex-detail h3 [role=img] path').getAttribute('d')),originIcons.Pessoal)
  assert.equal(await page.eval(s=>document.querySelector(s).value,composer),'')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='/design-review ',composer)
  assert.equal(await page.eval(()=>document.querySelector('.composer-marks mark')?.textContent),'/design-review')
  await page.chord('Mod+A')
  await page.type('Use /q')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='/qa'))
  assert.equal(await page.eval(()=>document.querySelector('.composer-menu [role=option] strong [title="Projeto"] path').getAttribute('d')),originIcons.Projeto)
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='Use /qa ',composer)
  await page.chord('Mod+A')
  await page.type('/status detalhes')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.composer-error')?.textContent.includes('abrir o painel'))
  assert.equal(await page.eval(s=>document.querySelector(s).value,composer),'/status detalhes')
  await page.chord('Mod+A')
  await page.type('/status')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-status')?.textContent.includes('0.178.0')).catch(async error=>{
    const view=await page.eval(s=>({draft:document.querySelector(s)?.value,focus:document.activeElement?.outerHTML,
      panel:document.querySelector('.codex-panel')?.textContent}),composer)
    t.diagnostic(JSON.stringify({view,transport:await transport(page)}))
    throw error
  })
  assert.equal(await page.eval(()=>document.querySelector('.codex-status details')),null)
  await page.key('Escape')
  await page.type('/mcp')
  await page.key('Enter')
  const mcpFooter='.codex-mcp footer'
  await waitFor(page,s=>!!document.querySelector(s+' button:enabled'),mcpFooter)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' button')].map(button=>button.textContent),mcpFooter),['Atualizar'])
  const indicators=await page.eval(()=>[...document.querySelectorAll('.codex-mcp .codex-list button')].map(row=>{
    const dot=row.querySelector('.codex-mcp-dot')
    const name=dot.nextElementSibling.getBoundingClientRect()
    const indicator=dot.getBoundingClientRect()
    const {borderLeftWidth,paddingLeft}=getComputedStyle(row)
    const left=row.getBoundingClientRect().left+parseFloat(borderLeftWidth)+parseFloat(paddingLeft)
    return {state:dot.dataset.state,color:getComputedStyle(dot).backgroundColor,label:dot.getAttribute('aria-label'),
      aligned:Math.abs(indicator.left-left)<1&&indicator.right<name.left}
  }))
  assert.deepEqual(indicators.map(({state,label})=>[state,label]),[
    ['failed','Falha na conexão'],['connected','Conectado'],['notStarted','Ainda não iniciado'],
  ])
  assert.ok(indicators.every(indicator=>indicator.aligned))
  assert.equal(new Set(indicators.map(indicator=>indicator.color)).size,3)
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.codex-mcp h3 .codex-mcp-dot')).backgroundColor),indicators[0].color)
  const mcpActions=async()=>(await transport(page)).filter(row=>row.action.startsWith('mcp.')).map(row=>row.action)
  const beforeReload=(await mcpActions()).length
  const holdReload=join(page.dir,'hold-codex-composer-mcp.reload')
  await writeFile(holdReload,'')
  await clickAgentControl(page,mcpFooter+' button','Atualizar')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload']))
  assert.equal(await page.eval(s=>document.querySelector(s+' button').disabled,mcpFooter),true)
  await removeFile(holdReload)
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload','mcp.list']))
  await waitFor(page,s=>!!document.querySelector(s+' button:enabled'),mcpFooter)
  await clickAgentControl(page,'.codex-mcp .codex-detail button','Tentar reconectar')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload','mcp.list','mcp.reload','mcp.list']))
  await clickAgentControl(page,'.codex-mcp .codex-list button','fixture-search')
  await waitFor(page,()=>document.querySelector('.codex-mcp h3 .codex-mcp-dot')?.dataset.state==='connected')
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.codex-mcp h3 .codex-mcp-dot')).backgroundColor),indicators[1].color)
  const beforeShortcut=(await mcpActions()).length
  await page.key('Escape')
  await page.type('/mcp reconnect')
  await page.key('Enter')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeShortcut),['mcp.list','mcp.reload','mcp.list']))
  assert.equal((await transport(page)).filter(row=>row.agent==='codex'&&row.action==='send').length,0)
})

test('CODEX-COMPOSER distingue carregamento, atualização e dados indisponíveis',async t=>{
  const {page}=await activeSessionFixture(t)
  const {target}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'ask-for-approval'})
  await packCommand(page,'session.rename',target,{title:'Carregamento Codex'})
  const hold=action=>join(page.dir,'hold-codex-composer-'+action)
  const actions=['skills.list','status.read','mcp.list']
  await Promise.all(actions.map(action=>writeFile(hold(action),'')))
  await writeFile(join(page.dir,'codex-composer-skills'),JSON.stringify([
    {name:'qa',path:'/fixture/qa/SKILL.md',scope:'repo',description:'Verificar o projeto'},
    {name:'design-review',path:'/fixture/design-review/SKILL.md',scope:'user',description:'Revisar a interface'},
  ]))
  await packOpenSession(page,'Carregamento Codex')
  const initial=async name=>{
    await page.type('/'+name)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s+' .codex-loading')?.textContent==='Carregando…','.codex-'+name)
    assert.equal(await page.eval(s=>!!document.querySelector(s+' footer kbd'),'.codex-'+name),false)
  }
  const refreshing=panel=>waitFor(page,s=>document.querySelector(s+' footer [role=status]')?.textContent==='Atualizando…',panel)
  await clickCenter(page,'.composer-field textarea')
  await initial('skills')
  assert.equal(await page.eval(()=>document.activeElement===document.querySelector('.codex-skills input[type=search]')),true)
  await page.type('qa')
  await removeFile(hold('skills.list'))
  await waitFor(page,()=>document.querySelector('.codex-skills .codex-list strong')?.textContent==='qa')
  assert.equal(await page.eval(()=>{
    const row=document.querySelector('.codex-skills .codex-list button')
    const style=getComputedStyle(row)
    const left=row.getBoundingClientRect().left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft)
    return [...row.children].every(child=>Math.abs(child.getBoundingClientRect().left-left)<1)
  }),true)
  await writeFile(hold('skills.list'),'')
  await clickAgentControl(page,'.codex-skills footer button','Atualizar')
  await refreshing('.codex-skills')
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills .codex-list strong')?.textContent),'qa')
  await removeFile(hold('skills.list'))
  await page.key('Escape')
  await initial('mcp')
  assert.equal(await page.eval(()=>document.querySelector('.codex-mcp').textContent.includes('Nenhum servidor')),false)
  await removeFile(hold('mcp.list'))
  await waitFor(page,()=>!!document.querySelector('.codex-mcp .codex-list button'))
  await page.key('Escape')
  await initial('status')
  assert.equal(await page.eval(()=>document.querySelector('.codex-status').textContent.match(/indisponível/i)),null)
  assert.equal(await page.eval(()=>!!document.querySelector('.codex-status-grid')),false)
  await removeFile(hold('status.read'))
  await waitFor(page,()=>document.querySelector('.codex-status-grid')?.textContent.includes('0.178.0'))
  assert.match(await page.eval(()=>document.querySelector('.codex-status-grid').textContent),/Cotas da conta indisponíveis/)
  await writeFile(hold('status.read'),'')
  await clickAgentControl(page,'.codex-status footer button','Atualizar')
  await refreshing('.codex-status')
  assert.match(await page.eval(()=>document.querySelector('.codex-status-grid').textContent),/0\.178\.0/)
  await removeFile(hold('status.read'))
  await waitFor(page,()=>document.querySelector('.codex-status footer [role=status]')?.textContent.includes('Leitura de'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.codex-status'))
})

test('CMD-02 substitui catálogo vazio por atualização',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Nenhum comando'),slashMenu)
  await commandFixture(page,'claude',[commandItem('atualizado')])
  await writeFile(join(page.dir,'native-command-change-claude'),'um')
  await waitFor(page,s=>document.querySelector(s+' [role=option] strong')?.textContent==='/atualizado',slashMenu)
  assert.deepEqual(await slashLabels(page),['/atualizado'])
})

test('CMD-03 mostra nome descrição e argumento',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('revisar','Revisa as mudanças do agente','<arquivo> [modo]')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] :is(strong,small)')].map(el=>el.textContent),slashMenu),
    ['/revisar','Revisa as mudanças do agente','<arquivo> [modo]'])
})

test('CMD-08 mostra descoberta pendente',async t=>{
  const {page}=await activeSessionFixture(t)
  const hold=join(page.dir,'native-command-hold-claude')
  await commandFixture(page,'claude',[commandItem('concluido')])
  await writeFile(hold,'')
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Carregando'),slashMenu)
  assert.deepEqual(await slashLabels(page),[])
  await removeFile(hold)
  await waitFor(page,s=>document.querySelector(s+' [role=option] strong')?.textContent==='/concluido',slashMenu)
})

test('CMD-09 distingue catálogo vazio de falha',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Nenhum comando'),slashMenu)
  await writeFile(join(page.dir,'native-command-error-claude'),'')
  await writeFile(join(page.dir,'native-command-change-claude'),'falha')
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent==='Catálogo da sessão indisponível no ensaio',slashMenu)
  assert.deepEqual(await slashLabels(page),[])
})

test('ERR-05 ignora catálogo atrasado de contexto anterior',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:second}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
  await packCommand(page,'session.rename',second,{title:'Outro catálogo'})
  const thread=async target=>(await packCommand(page,'chat.commands',target,{connect:true})).context.threadId
  const firstThread=await thread(origin)
  const secondThread=await thread(second)
  const fixture=async(id,name)=>writeFile(join(page.dir,`native-commands-claude-${id}-full-access`),
    JSON.stringify([commandItem(name)]))
  await fixture(firstThread,'primeira-sessao')
  await fixture(secondThread,'segunda-sessao')
  await commandFixture(page,'codex',[commandItem('novo-provider')])
  const delivered=join(page.dir,'native-command-replies')
  await writeFile(delivered,'')
  const replies=async()=> (await readFile(delivered,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
  async function arrivingLate(id,change,expected,oldReply){
    const hold=join(page.dir,'native-command-hold-claude-'+id)
    await writeFile(hold,'')
    try{
      await invokeSlashMenu(page)
      await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='commandHeld'&&row.thread===id)))
      await change()
      await invokeSlashMenu(page)
      await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),expected))
    }finally{
      await removeFile(hold)
    }
    await t.waitFor(async()=>assert.ok((await replies()).some(oldReply)))
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.deepEqual(await slashLabels(page),expected)
    await page.key('Escape')
  }
  await arrivingLate(firstThread,()=>packOpenSession(page,'Outro catálogo'),['/segunda-sessao'],
    row=>row.ok&&row.threadId===firstThread)
  await arrivingLate(secondThread,()=>packCommand(page,'session.selectProvider',second,{provider:'codex'}),['/mcp','/skills','/status','/novo-provider'],
    row=>!row.ok&&row.sessionId===second.sessionId)
})

test('ACPX-UI ACP-08 conserva a entrada quando o agente ou login falta',async t=>{
  const {page}=await activeSessionFixture(t)
  const unavailable=join(page.dir,'acpx-open-unavailable')
  const draft='/review arquivo de teste.md'
  for(const [status,title] of [['missing','Agente indisponível'],['login','Agente sem login']]){
    await writeFile(unavailable,status)
    const {target}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
    await packCommand(page,'session.rename',target,{title})
    await packOpenSession(page,title)
    await clickCenter(page,'.composer-field textarea')
    await page.chord('Mod+A')
    await page.type(draft)
    await page.key('Enter')
    await waitFor(page,()=>document.querySelector('.composer-field textarea').value.includes('/review'))
    await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='acpxOpenRejected'&&row.status===status)))
    await waitFor(page,expected=>[...document.querySelectorAll('.workspace-pane-content[data-focused=true] [role=alert]')]
      .some(alert=>alert.textContent.includes(expected)),
      status==='missing'?'Claude Code indisponível no ensaio':'Claude Code sem login no ensaio')
    assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  }
})

test('ACPX-UI CMD-01 abre o catálogo completo no modo da sessão',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {context}=await packCommand(page,'chat.commands',origin,{connect:true})
  const ids=Array.from({length:24},(_,n)=>'comando-'+(n+1))
  await writeFile(join(page.dir,`native-commands-claude-${context.threadId}-full-access`),JSON.stringify([...ids,ids[0]].map(name=>commandItem(name))))
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),ids.map(name=>'/'+name)))
  await page.key('Escape')
  await writeFile(join(page.dir,`native-commands-claude-${context.threadId}-ask-for-approval`),
    JSON.stringify([commandItem('consulta')]))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/consulta']))
})

test('ACPX-UI CMD-02 atualiza o menu aberto quando o agente muda o catálogo',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('existente'),commandItem('remover')])
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/existente','/remover']))
  await commandFixture(page,'claude',[commandItem('existente'),commandItem('adicionado')])
  await writeFile(join(page.dir,'native-command-change-claude'),'acpx-catalog')
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/existente','/adicionado']))
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/')
})

test('ACPX-UI CMD-03 mostra descrição e dica de argumento',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('review','Revisar mudanças','<arquivo>')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] :is(strong,small)')].map(el=>el.textContent),slashMenu),
    ['/review','Revisar mudanças','<arquivo>'])
  await page.key('Tab')
  await page.type('arquivo de teste.md')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/review arquivo de teste.md')
})

test('ACPX-UI CMD-04 executa comando e mostra resultado no chat',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('review','Revisar mudanças','<arquivo>')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  await page.key('Tab')
  await page.type('arquivo.md')
  await page.key('Enter')
  await visibleTranscript(page,['Revisão de arquivo.md concluída'])
  await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='nativeCommand'&&row.text==='/review arquivo.md')))
  assert.ok((await transport(page)).every(row=>row.action!=='send'||row.text!=='/review arquivo.md'))
  await commandFixture(page,'claude',[])
  await packCommand(page,'chat.send',origin,{text:'/review arquivo.md'})
  await visibleTranscript(page,['Revisão de arquivo.md concluída','Texto recebido: /review arquivo.md'])
  assert.equal((await transport(page)).filter(row=>row.action==='nativeCommand'&&row.text==='/review arquivo.md').length,1)
})

test('ACPX-UI CMD-06 envia caminho absoluto como texto',async t=>{
  const {page}=await activeSessionFixture(t)
  const text='/home/usuario/documentos/planilha.csv'
  await commandFixture(page,'claude',[commandItem('home')])
  await clickCenter(page,'.composer-field textarea')
  await page.type(text)
  await page.key('Enter')
  await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='send'&&row.text===text)))
  assert.ok((await transport(page)).every(row=>row.action!=='nativeCommand'||row.text!==text))
})

test('ACPX-UI ERR-01 ignora atualização de um contexto anterior',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:next}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
  await packCommand(page,'session.rename',next,{title:'Catálogo atual'})
  const first=(await packCommand(page,'chat.commands',origin,{connect:true})).context.threadId
  const second=(await packCommand(page,'chat.commands',next,{connect:true})).context.threadId
  const seed=async(thread,name)=>writeFile(join(page.dir,`native-commands-claude-${thread}-full-access`),JSON.stringify([commandItem(name)]))
  await seed(first,'antigo')
  await seed(second,'atual')
  await packOpenSession(page,'Catálogo atual')
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/atual']))
  const cursor=await withStore(page,store=>store.events(0).at(-1)?.sequence??0)
  await seed(first,'atrasado')
  await writeFile(join(page.dir,`native-command-change-claude-${first}`),'atrasado')
  await t.waitFor(async()=>assert.ok(await withStore(page,store=>store.events(cursor).some(event=>
    event.kind==='chat.commands.changed'&&event.target.sessionId===origin.sessionId&&event.payload.context.threadId===first))))
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.deepEqual(await slashLabels(page),['/atual'])
  await seed(second,'atual-revisado')
  await writeFile(join(page.dir,`native-command-change-claude-${second}`),'atual-revisado')
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/atual-revisado']))
})

test('ACPX-UI POL-02 envia o formulário com o campo opcional em branco',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  await packCommand(page,'chat.send',origin,{text:'AGUARDAR FORMULÁRIO ACP'})
  const card='.request-card.question.pending'
  await waitFor(page,selector=>document.querySelector(selector)?.textContent.includes('Sufixo (opcional)'),card)
  assert.equal(await page.eval(selector=>document.querySelector(selector+' .request-actions button').disabled,card),true)
  await clickCenter(page,card+' .request-option:first-child')
  const submit=card+' .request-actions button:enabled'
  await page.eval(selector=>document.querySelector(selector).scrollIntoView({block:'nearest'}),submit)
  await waitFor(page,selector=>{
    const button=document.querySelector(selector),rect=button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
  },submit)
  await clickCenter(page,submit)
  const thread=(await packCommand(page,'chat.commands',origin)).context.threadId
  const answered=async()=>(await transport(page)).filter(row=>row.action==='formAnswer')
  await t.waitFor(async()=>assert.equal((await answered()).length,1),{timeout:5000}).catch(async error=>{
    const requests=await withStore(page,store=>store.events(0).filter(event=>event.kind==='chat.request').map(event=>event.payload))
    throw Error(JSON.stringify(requests),{cause:error})
  })
  assert.deepEqual((await answered()).map(row=>[row.thread,row.answers]),[[thread,{Formato:'JSON'}]])
})

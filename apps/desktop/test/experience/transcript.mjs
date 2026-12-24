import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { clickAgentControl, clickCenter, packActivityPage, packCapture, packCommand, resizeView, settingsScreen, withStore } from './shared.mjs'

const exportToken='atividade_revisao_'.repeat(12)
const executionCommand="mkdir -p rascunhos/relatorios && printf '%s' '"+exportToken+"'"
const exportDates=[
  '2026-05-20 1779246000',
  '2026-07-01 1782874800',
  '2026-08-01 1785553200',
  '2026-09-01 1788231600',
  '2026-10-01 1790823600',
  '2026-11-01 1793502000',
  '2026-12-01 1796094000',
  '2027-01-01 1798772400',
].join('\n')
const executionOutput=exportDates+'\n'+'resultado_'.repeat(14)
const executionDescription='Exporta as anotações de revisão em arquivos Markdown, uma janela de tempo por tarefa. Referência '+exportToken
const executionProof=[executionCommand,executionOutput,executionDescription]
const referenceCommand=[
  'mkdir -p exportacao &&',
  'for d in 2026-05-20 2026-07-01 2026-08-01 2026-09-01 2026-10-01 2026-11-01 2026-12-01 2027-01-01;',
  'do printf \'%s %s\\n\' "$d" "$(TZ=America/Sao_Paulo date -d "$d" +%s)"; done',
].join(' ')
const referenceDescription="export const meta = { name: 'exportar-canal', description: 'Organiza as conversas e respostas por janela mensal, verifica as datas de corte e salva o material em arquivos Markdown.' }"
const referenceExecution=[referenceCommand,exportDates,referenceDescription]
const referenceStart='Vou conferir o volume e o formato das conversas antes de exportar o canal.'
const referencePlan='Vou usar sete tarefas em paralelo, uma por janela mensal, com saída em `exportacao/`.'
const referenceAnswer=[
  'Iniciei a exportação de sete janelas em paralelo, de maio a dezembro.',
  '- 20/05 a 30/06, depois julho, agosto, setembro, outubro, novembro e dezembro.',
  'Cada tarefa salva as conversas no formato `AAAA-MM-DD--tema.md` e marca anexos sem acesso com `[ANEXO NÃO LIDO]`.',
  'Mensagens sem respostas vão para `mensagens-avulsas--janela.md`. Avisos de entrada no canal ficam de fora.',
].join('\n\n')

async function openLongExecution(t,size,{reference=false}={}) {
  const {page,origin}=await packActivityPage(t)
  await page.resize(size)
  await waitFor(page,([width,height])=>window.innerWidth===width&&window.innerHeight===height,size)
  const [command,output,description]=reference ? referenceExecution : executionProof
  await withStore(page,store=>{
    const at=Date.now()
    const append=(kind,payload)=>store.append({target:origin,operationId:crypto.randomUUID()},kind,{...payload,at})
    const answer=text=>append('chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'claude',text,streaming:false})
    answer(reference ? referenceStart : 'Vou conferir o volume e o formato das anotações antes de montar os arquivos.')
    if(reference){
      append('chat.item',{kind:'thinking',itemId:'execution-plan',text:'Conferir o formato das notas antes de dividir a exportação.',startedAt:at-1000,endedAt:at})
      append('chat.item',{kind:'tool',itemId:'execution-context',name:'other',input:{description:'Consulta a estrutura de tópicos e respostas'},state:'completed'})
    }
    answer(reference ? referencePlan : 'Separei a revisão em janelas mensais. Cada tarefa grava o material correspondente em `rascunhos/relatorios`.')
    append('chat.item',{kind:'tool',itemId:'execution-command',name:'Bash',input:{command},state:'completed',output})
    append('chat.item',{kind:'tool',itemId:'execution-workflow',name:'Workflow',input:{description},state:'completed'})
    answer(reference ? referenceAnswer : 'Os relatórios ficam na pasta da atividade. Cada arquivo preserva as referências e os resultados da respectiva janela.')
  })
  const toggle=async selector=>{
    await waitFor(page,s=>document.querySelector(s),selector)
    await page.eval(selector=>document.querySelector(selector).focus(),selector)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='true',selector)
  }
  await toggle(reference ? '.timeline-row.group ~ .timeline-row.group .fold-toggle' : '.work-group > .fold-toggle')
  await toggle('.work-group-rows > :first-child .tool-toggle')
  assert.ok(await page.eval(()=>{
    const line=document.querySelector('.work-group-rows > :first-child .tool-line')
    return line.querySelector('.tool-chevron')?.closest('button')===line.querySelector('.tool-toggle') &&
      !line.querySelector('button[aria-hidden=true]')
  }))
  return page
}

async function assertExecutionWidth(page,expected=executionProof) {
  const actual=await page.eval(()=>{
    const history=document.querySelector('.history-scroll')
    const column=history.querySelector('.timeline').getBoundingClientRect()
    const elements=[
      ...history.querySelectorAll('.work-group-rows > :first-child .tool-pre'),
      history.querySelector('.work-group-rows > :last-child .tool-target'),
    ]
    return {
      history:[history.scrollLeft,history.scrollWidth,history.clientWidth],
      blocks:elements.map(element=>{
        const box=element.getBoundingClientRect()
        const text=new Range()
        text.selectNodeContents(element)
        const fragments=[...text.getClientRects()].filter(rect=>rect.width>0)
        return {
          text:element.textContent,lines:new Set(fragments.map(rect=>rect.top)).size,
          inside:box.left>=column.left-1&&box.right<=column.right+1 &&
            fragments.every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1),
          widths:[element.scrollWidth,element.clientWidth],
        }
      }),
    }
  })
  assert.deepEqual(actual.blocks.map(block=>block.text),expected)
  assert.equal(actual.history[0],0)
  assert.ok(actual.history[1]<=actual.history[2]+1,'history has no horizontal overflow')
  for(const block of actual.blocks){
    assert.ok(block.inside,'rendered text stays inside its row and the chat column')
    assert.ok(block.lines>1,'long text occupies more than one line')
    assert.ok(block.widths[0]<=block.widths[1]+1,'the row has no horizontal overflow')
  }
}

test('PACK-078 Execução expandida cabe na coluna',async t=>{
  const size=[1459,744]
  const page=await openLongExecution(t,size)
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('Home')
  await assertExecutionWidth(page)
  const reference=await openLongExecution(t,size,{reference:true})
  await reference.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await reference.chord('Home')
  await reference.eval(()=>document.activeElement.blur())
  await assertExecutionWidth(reference,referenceExecution)
  await reference.eval(()=>document.fonts.ready.then(()=>true))
  await waitFor(reference,()=>{
    const history=document.querySelector('.history-scroll')
    if(history.scrollTop===0 && document.querySelector('[data-jump-end]'))return true
    history.scrollTop=0
    return false
  })
  const point=await reference.eval(()=>{
    const box=document.querySelector('.history-scroll').getBoundingClientRect()
    return [box.left+12,box.top+80]
  })
  await reference.wheel(...point,0,150)
  await waitFor(reference,()=>{
    const scroll=document.querySelector('.history-scroll'),history=scroll.getBoundingClientRect()
    const output=[...scroll.querySelectorAll('.work-group-rows .tool-pre')]
    return scroll.scrollTop>0 && output.length===2 && output.every(block=>{
      const box=block.getBoundingClientRect()
      return box.top>=history.top && box.bottom<=history.bottom
    })
  })
  // Include the introduction and both outputs in the same reference image.
  const captureSize=[1459,840]
  await resizeView(reference,...captureSize)
  await reference.eval(()=>{document.querySelector('.history-scroll').scrollTop=0})
  const referenceFrame=([width,height,start])=>{
    const scroll=document.querySelector('.history-scroll'),history=scroll.getBoundingClientRect()
    const intro=[...scroll.querySelectorAll('p')].find(p=>p.textContent===start)
    const output=[...scroll.querySelectorAll('.work-group-rows .tool-pre')]
    return innerWidth===width && innerHeight===height && intro?.getBoundingClientRect().top>=history.top &&
      output.length===2 && output.every(block=>block.getBoundingClientRect().bottom<=history.bottom) &&
      scroll.querySelector('.work-group button[aria-expanded=false]')?.textContent==='Usou 1 ferramenta'
  }
  const frame=[...captureSize,referenceStart]
  await packCapture(reference,'execucao',captureSize)
  assert.equal(await reference.eval(referenceFrame,frame),true)
})

test('PACK-102 Token longo quebra sem corte na janela mínima',async t=>{
  const page=await openLongExecution(t,[700,480])
  await assertExecutionWidth(page)
})

test('PACK-079 Chat sem Local da sessão nos dois idiomas',async t=>{
  const {page}=await packActivityPage(t)
  for(const [locale,location] of [['pt-BR','Local da sessão'],['en','Session location']]){
    if(locale==='en'){
      await clickCenter(page,'.rail-settings')
      await settingsScreen(page,'appearance')
      await waitFor(page,()=>document.querySelector('[data-preference=locale]'))
      await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
      await page.chord('Home')
      await waitFor(page,()=>document.documentElement.lang==='en')
      await clickCenter(page,'.activity-rail [title^="Activities"]')
    }
    await waitFor(page,()=>document.querySelector('.nav-session'))
    await clickCenter(page,'.nav-session')
    await waitFor(page,()=>document.querySelector('.chat-view .chat-composer textarea'))
    assert.equal(await page.eval(()=>document.documentElement.lang),locale)
    const controls=await page.eval(()=>[...document.querySelectorAll('.chat-view :is(summary, button)')].map(
      control=>[control.textContent.trim(),control.getAttribute('aria-label')]))
    assert.ok(!controls.flat().includes(location),locale)
  }
})

test('PACK Conversa preserva o caminho usado por ferramentas, explorador e terminal',async t=>{
  const {page,origin}=await packActivityPage(t)
  const {path}=await packCommand(page,'files.list',page.scope)
  const name='caminho-preservado.txt',absolute=join(path,name)
  await writeFile(absolute,'Notas no diretório da sessão.\n')
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',{
    kind:'tool',itemId:'relative-read',name:'Read',input:{file_path:absolute},state:'completed',at:Date.now(),
  }))
  await waitFor(page,name=>document.querySelector('.tool-path')?.textContent===name,name)
  await clickCenter(page,'.tool-path')
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Notas no diretório da sessão.'))
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
  const tree='.explorer [role=tree]'
  const menu='.context-menu:popover-open [role=menuitem]'
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(row=>row.textContent===name),tree,name)
  await page.eval(tree=>document.querySelector(tree).focus(),tree)
  await page.chord('Shift+F10')
  await waitFor(page,menu=>document.querySelector(menu),menu)
  assert.ok(await page.eval(menu=>[...document.querySelectorAll(menu)].some(
    action=>action.textContent==='Revelar no gerenciador de arquivos'&&!action.disabled),menu))
  await clickAgentControl(page,menu,'Mencionar no chat')
  await waitFor(page,name=>document.activeElement.matches('.chat-composer textarea')&&document.activeElement.value==='@'+name+' ',name)
  await page.key('Enter')
  await waitFor(page,name=>document.querySelector('.user-message:not([data-pending]) .user-bubble')?.textContent.trim()==='@'+name,name)
  await withStore(page,store=>{
    const sent=store.events(0).findLast(event=>event.kind==='chat.message'&&event.payload.role==='user')
    assert.equal(sent.payload.text.trim(),'@'+name)
    assert.equal(sent.target.sessionId,origin.sessionId)
  })
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  for(const key of process.platform==='win32'?'cd':'pwd')await page.key(key)
  await page.key('Enter')
  await waitFor(page,path=>document.querySelector('.xterm-rows')?.textContent.replace(/\\/g,'/').includes(path),path.replace(/\\/g,'/'))
})

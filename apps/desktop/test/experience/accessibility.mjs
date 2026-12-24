import { themeIds } from '../appearance.mjs'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { captureReview, chip, clickCenter, meter, openUsage, resizeView, reviewTheme, row, settingsScreen, shortcutPage, usagePage, usageState } from './shared.mjs'

// Composite the computed colors over the real ancestor backgrounds before comparing sRGB luminances.
async function fieldContrast(page,selector,focused=false) {
  return page.eval((selector,focused)=>{
    const control=document.querySelector(selector)
    const style=getComputedStyle(control)
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
    const parents=[]
    for(let node=control.parentElement;node;node=node.parentElement)parents.unshift(node)
    function luminance(colors) {
      ctx.clearRect(0,0,1,1)
      for(const color of colors){ctx.fillStyle=color;ctx.fillRect(0,0,1,1)}
      const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>{
        const n=v/255
        return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4
      })
      return .2126*r+.7152*g+.0722*b
    }
    const exterior=parents.map(el=>getComputedStyle(el).backgroundColor)
    const interior=[...exterior,style.backgroundColor]
    const ink=focused?style.outlineColor:style.borderTopColor
    const ratios=[interior,exterior].map(bg=>{
      const a=luminance(bg),b=luminance([...bg,ink])
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
    })
    return {ratios,width:parseFloat(focused?style.outlineWidth:style.borderTopWidth),
      line:focused?style.outlineStyle:style.borderTopStyle,keyboard:control.matches(':focus-visible')}
  },selector,focused)
}

test('REV VIS-01 bordas dos controles atingem 3 para 1 contra cada superfície nos seis temas',async t=>{
  const page=await shortcutPage(t)
  for(const theme of themeIds){
    await reviewTheme(page,theme)
    for(const [screen,selector] of [['appearance','[data-preference=theme]'],['appearance','[data-color=background]'],
      ['archive','.settings-detail input[type=number]'],['shortcuts','.settings-detail input[type=search]']]){
      await settingsScreen(page,screen)
      await page.eval(selector=>document.querySelector(selector).blur(),selector)
      const {width,line,ratios}=await fieldContrast(page,selector)
      assert.ok(width>0 && line!=='none',theme+' '+selector)
      for(const ratio of ratios)assert.ok(ratio>=3,theme+' '+selector+' '+ratio)
    }
    await page.eval(()=>document.querySelector('.activity-rail [aria-label="Atividades"]').click())
    await waitFor(page,()=>document.querySelector('.chat-composer textarea'))
    await page.eval(()=>document.activeElement.blur())
    const border=await fieldContrast(page,'.chat-composer')
    assert.ok(border.width>=1 && border.line==='solid' && border.ratios.every(r=>r>=3),theme+' compositor '+border.ratios)
    await page.eval(()=>document.querySelector('.chat-composer textarea').focus())
    await page.key('Tab')
    await page.chord('Shift+Tab')
    assert.ok(await page.eval(()=>document.querySelector('.chat-composer textarea').matches(':focus-visible')),theme)
    const ring=await fieldContrast(page,'.chat-composer',true)
    assert.ok(ring.width>=2 && ring.line==='solid' && ring.ratios.every(r=>r>=3),theme+' foco do compositor '+ring.ratios)
    t.diagnostic(theme+' · contraste mínimo do compositor: '+Math.min(...border.ratios).toFixed(2)+' sem foco, '+Math.min(...ring.ratios).toFixed(2)+' com foco')
    await page.eval(()=>document.querySelector('.rail-settings').click())
    await waitFor(page,()=>document.querySelector('[data-settings-page="appearance"]'))
  }
})

test('REV VIS-02 indicador de foco por teclado é visível nos seis temas',async t=>{
  const page=await shortcutPage(t)
  for(const theme of themeIds){
    await reviewTheme(page,theme)
    await page.chord('Tab')
    for(const selector of ['[data-color=background]','[data-preference=theme]']){
      await page.eval(s=>document.querySelector(s).focus(),selector)
      const {width,line,ratios,keyboard}=await fieldContrast(page,selector,true)
      assert.ok(keyboard && width>=2 && line==='solid',theme+' '+selector)
      for(const ratio of ratios)assert.ok(ratio>=3,theme+' '+selector+' '+ratio)
    }
    const file=theme==='dark'?'foco-temas.png':'foco-temas-'+theme+'.png'
    await captureReview(page,file)
    await settingsScreen(page,'shortcuts')
    await waitFor(page,()=>document.querySelector('.shortcut-group summary'))
    await page.eval(()=>document.querySelector('[data-shortcut-search]').focus())
    const search=await fieldContrast(page,'[data-shortcut-search]',true)
    assert.ok(search.keyboard && search.width>=2 && search.line==='solid' && search.ratios.every(r=>r>=3),theme+' search')
  }
})

test('REV VIS-08 nome público verificado consta apenas no detalhe da conta correspondente',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  assert.doesNotMatch(await page.eval(s=>document.querySelector(s).outerHTML,meter),/fixture|segunda-conta/)
  await openUsage(page)
  const heading=()=>page.eval(s=>document.querySelector(s+' h3').textContent,row('copilot'))
  assert.match(await heading(),/GitHub Copilot.*fixture/)
  await usageState(page,'second-account')
  assert.match(await heading(),/GitHub Copilot.*segunda-conta/)
  assert.doesNotMatch(await page.eval(()=>document.querySelector('.subscription-detail').innerText),/fixture/)
  await usageState(page,'second-cache')
  const cached=await page.eval(s=>document.querySelector(s).innerText,row('copilot'))
  for(const text of ['segunda-conta','Desatualizado','7 créditos'])assert.ok(cached.includes(text),cached)
  assert.doesNotMatch(await page.eval(s=>document.querySelector(s).outerHTML,meter),/fixture|segunda-conta/)
})
test('REV VIS-09 provedor sem nome conserva métricas e omite identificadores internos',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  assert.deepEqual(await page.eval(s=>[document.querySelector(s+' h3').textContent,...[...document.querySelectorAll(s+' dd')].map(el=>el.firstChild.textContent)],row('claude')),['Claude Code','19%','87%'])
  await usageState(page,'mismatch')
  assert.deepEqual(await page.eval(s=>[document.querySelector(s+' h3').textContent,document.querySelector(s+' p').textContent],row('copilot')),['GitHub Copilot','Indisponível'])
  assert.doesNotMatch(await page.eval(()=>document.querySelector('footer').outerHTML),/fixture@example.invalid|github\.com|[0-9a-f]{64}/)
})

test('REV VIS-03 80 por cento recebe sinal além da cor e descrição enquanto 79 mantém o estado normal',async t=>{
  const page=await usagePage(t)
  await openUsage(page)
  for(const percent of [79,80]){
    await usageState(page,'threshold-'+percent)
    const mark=await page.eval(s=>{
      const chip=document.querySelector(s),icon=chip.querySelector('[title="Uso elevado"] svg')
      return {metric:chip.querySelector('strong').textContent,signal:!!icon?.getClientRects().length,
        description:chip.closest('button').getAttribute('aria-description')}
    },chip('claude'))
    assert.equal(mark.metric,percent+'%')
    assert.equal(mark.signal,percent===80)
    assert.equal(mark.description.includes('Uso elevado'),percent===80)
  }
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.subscription-detail'))
  await captureReview(page,'consumo.png')
})
test('REV VIS-04 acionador focado comunica ação métrica e estado para percentual e saldo',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await page.eval(s=>document.querySelector(s).focus(),meter)
  const accessible=await page.eval(()=>[document.activeElement.getAttribute('aria-label'),document.activeElement.getAttribute('aria-description')])
  assert.match(accessible[0],/Claude Code 87%.*Abrir uso das assinaturas/)
  for(const text of ['Claude Code 87% · Atual · Uso elevado','Codex 13 créditos · Atual','GitHub Copilot 0 créditos · Atual'])assert.ok(accessible[1].includes(text),accessible)
})
test('REV VIS-05 zero válido indisponível e desatualizado têm apresentações distintas',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  const description=()=>page.eval(s=>document.querySelector(s).getAttribute('aria-description'),meter)
  assert.match(await description(),/GitHub Copilot 0 créditos · Atual/)
  await openUsage(page)
  await usageState(page,'failed')
  assert.match(await description(),/Claude Code 87% · Desatualizado/)
  assert.ok(await page.eval(s=>document.querySelector(s+' strong').textContent==='87%' &&
    !!document.querySelector(s+' [title="Desatualizado"] svg'),chip('claude')))
  await usageState(page,'mismatch')
  assert.match(await description(),/GitHub Copilot Indisponível/)
  assert.doesNotMatch(await description(),/0 créditos/)
  assert.equal(await page.eval(s=>document.querySelector(s+' strong').textContent,chip('copilot')),'--')
})
async function panelGeometry(page){
  return page.eval(()=>{
    const panel=document.querySelector('.subscription-detail'),box=panel.getBoundingClientRect()
    const button=document.querySelector('.subscription-footer > button').getBoundingClientRect()
    return {left:box.left-button.left,gap:button.top-box.bottom,inside:box.top>=0 && box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight,
      modal:panel.matches(':modal'),scroll:panel.scrollHeight-panel.clientHeight}
  })
}
async function checkAnchor(page){
  const geometry=await panelGeometry(page)
  assert.ok(Math.abs(geometry.left)<=1 && geometry.gap>=-1 && geometry.gap<=6,JSON.stringify(geometry))
  assert.ok(geometry.inside)
  assert.equal(geometry.modal,false)
}
test('REV VIS-06 clique Enter e Espaço abrem painel acima e alinhado à borda inicial do acionador',async t=>{
  const page=await usagePage(t)
  for(const gesture of ['click','Enter','Space']){
    if(gesture==='click')await clickCenter(page,meter)
    else await page.key(gesture==='Space'?' ':gesture)
    try {await waitFor(page,()=>document.querySelector('.subscription-detail'))}
    catch(error){throw Error(gesture+' não abriu o detalhe',{cause:error})}
    await checkAnchor(page)
    await page.key('Escape')
    await waitFor(page,s=>document.activeElement===document.querySelector(s) && !document.querySelector('.subscription-detail'),meter)
  }
})
test('REV VIS-07 ao reduzir até 700 por 480 o painel permanece ancorado contido e rolável',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await resizeView(page,700,480)
  await checkAnchor(page)
  assert.ok((await panelGeometry(page)).scroll>0)
  await page.eval(()=>document.querySelector('.subscription-detail [aria-label="Atualizar assinaturas"]').focus())
  await waitFor(page,()=>document.activeElement.getAttribute('aria-label')==='Atualizar assinaturas')
  assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.subscription-detail')
    return panel.scrollTop>0 && document.activeElement.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom
  }))
  await page.eval(()=>document.querySelector('.subscription-detail .icon-button').focus())
  await captureReview(page,'dropdown-assinaturas.png',[700,480])
})
test('REV VIS-10 Escape dentro do painel fecha e devolve o foco ao rodapé',async t=>{
  const page=await usagePage(t)
  await openUsage(page)
  await page.chord('Tab')
  assert.ok(await page.eval(()=>document.querySelector('.subscription-detail').contains(document.activeElement)))
  await page.key('Escape')
  await waitFor(page,s=>!document.querySelector('.subscription-detail') && document.activeElement===document.querySelector(s),meter)
  assert.equal(await page.eval(s=>document.querySelector(s).getAttribute('aria-expanded'),meter),'false')
})
test('REV VIS-11 segundo acionamento fecha e clique externo também executa a ação clicada',async t=>{
  const page=await usagePage(t)
  await clickCenter(page,meter)
  await waitFor(page,()=>document.querySelector('.subscription-detail'))
  await clickCenter(page,meter)
  await waitFor(page,s=>document.querySelector(s).getAttribute('aria-expanded')==='false',meter)
  await openUsage(page)
  await clickCenter(page,'.composer-field textarea')
  await waitFor(page,()=>!document.querySelector('.subscription-detail') && document.activeElement===document.querySelector('.composer-field textarea'))
  await page.type('rascunho após o clique')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'rascunho após o clique')
})
test('REV VIS-12 atualizar por teclado mantém o painel aberto e permite ler janelas renovações e saldos',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await page.eval(()=>document.querySelector('.subscription-detail [aria-label="Atualizar assinaturas"]').focus())
  assert.equal(await page.eval(()=>document.activeElement.getAttribute('aria-label')),'Atualizar assinaturas')
  await writeFile(join(page.dir,'usage-state'),'new')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s)?.innerText.includes('92%') && document.querySelector('footer').getAttribute('aria-busy')==='false',row('claude'))
  assert.equal(await page.eval(()=>document.activeElement.getAttribute('aria-label')),'Atualizar assinaturas')
  const values=await page.eval(s=>[...document.querySelector(s).querySelectorAll('dl time')].map(el=>el.dateTime),row('claude'))
  assert.deepEqual(values,['2031-03-01T12:00:00.000Z','2031-03-07T12:00:00.000Z'])
  assert.match(await page.eval(s=>document.querySelector(s).innerText,row('codex')),/13 créditos/)
})

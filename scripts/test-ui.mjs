import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import axe from 'axe-core'

const root = resolve('dist/storybook')
const types = {'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'}
const server = createServer(async (req,res)=>{
  try {
    const path = resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname))
    assert(path.startsWith(root+sep))
    const data = await readFile(path)
    res.setHeader('Content-Type',types[extname(path)] ?? 'application/octet-stream')
    res.end(data)
  } catch { res.writeHead(404).end() }
})
const entries = JSON.parse(await readFile(resolve(root,'index.json'),'utf8')).entries
const stories = Object.values(entries).filter(entry=>entry.type==='story')
assert(stories.length)
const requested = process.argv.slice(2)
const storyName = id=>id.split('--')[1]
for(const name of requested)assert(stories.some(({id})=>storyName(id)===name),`História desconhecida: ${name}`)
const results=[]
const browser = await chromium.launch({channel:'chrome'})
async function runVariant(width,locale,theme){
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width,height:800}})
  page.setDefaultTimeout(8000)
  // Each story reloads the iframe. Clear preferences before its modules read them.
  await page.addInitScript(()=>{
    if(location.pathname==='/iframe.html'){
      localStorage.clear()
      sessionStorage.clear()
    }
  })
  const issues=[]
  page.on('pageerror',error=>issues.push(error.message))
  const find = selector=>page.locator('#storybook-root '+selector)
  const key = value=>page.keyboard.press(value)
  async function focused(selector){
    await page.waitForFunction(selector=>document.activeElement.matches(selector),selector)
  }
  async function audit(id){
    const failures = await page.evaluate(async ()=>{
      const result = await window.axe.run('#storybook-root',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
      return result.violations.flatMap(rule=>rule.nodes.map(node=>[rule.id,node.target,node.failureSummary]))
    })
    for(const failure of failures)issues.push([id,...failure])
  }
  const interactions = {
    async escolhas(){
      const root=page.locator('#storybook-root')
      const project=root.getByRole('radio').first()
      const all=root.getByRole('radio').last()
      assert(await project.isChecked())
      await project.press('ArrowRight')
      assert(await all.isChecked())
      assert(!(await project.isChecked()))
      const days=root.getByRole('combobox')
      const enabled=root.getByRole('checkbox')
      assert.equal(await days.inputValue(),'15')
      await days.selectOption('30')
      await enabled.press('Space')
      assert(await days.isDisabled())
      await enabled.press('Space')
      assert(await days.isEnabled())
      assert.equal(await days.inputValue(),'30')
      assert(await all.isChecked())
    },
    async divisores(){
      for(const [orientation,axis,arrow] of [['vertical','x','ArrowRight'],['horizontal','y','ArrowDown']]){
        const handle=find(`hr[aria-orientation="${orientation}"]`)
        const start=(await handle.boundingBox())[axis]
        await handle.press(arrow)
        await focused(`hr[aria-orientation="${orientation}"]`)
        const moved=(await handle.boundingBox())[axis]
        assert(Math.abs(moved-start-16)<1,`${orientation}: ${start} → ${moved}, esperado avanço de 16 px`)
        await handle.press('Home')
        assert((await handle.boundingBox())[axis]<start)
        await handle.press('End')
        assert((await handle.boundingBox())[axis]>start)
        await handle.dblclick()
        assert.equal(await handle.getAttribute('aria-valuenow'),'50')
        assert.equal((await handle.boundingBox())[axis],start)
      }
    },
    async comentarios(){
      const options=find('.pr-comments .segmented button')
      const comments=find('.pr-comment')
      assert.equal(await comments.count(),2)
      await options.last().press('Enter')
      assert.equal(await comments.count(),1)
      assert.equal(await comments.locator('strong').textContent(),'CI')
      await options.nth(1).click()
      assert.equal(await comments.locator('strong').textContent(),'Ana')
      assert(await find('.checks').evaluate(panel=>panel.scrollWidth<=panel.clientWidth))
    },
    async segmentos(){
      const run=find('.action-toolbar > button')
      const options=find('.segmented button')
      const selected=()=>options.evaluateAll(items=>items.map(item=>item.getAttribute('aria-pressed')))
      assert.deepEqual(await selected(),['true','false'])
      assert(await options.last().isDisabled())
      await run.press('Enter')
      await key('Tab')
      await focused('.segmented button:first-of-type')
      await key('Tab')
      await key('Space')
      assert.deepEqual(await selected(),['false','true'])
      await focused('.segmented button:last-child')
      await options.first().click()
      assert.deepEqual(await selected(),['true','false'])
      assert(await find('.action-toolbar').evaluate(group=>group.scrollWidth<=group.clientWidth))
    },
    async variantes(){
      const option=find('.request-option')
      await option.press('Enter')
      assert.equal(await option.getAttribute('aria-pressed'),'true')
      assert(await find('[aria-busy=true]').evaluateAll(nodes=>nodes.length===8 && nodes.every(node=>node.disabled)))
    },
    async atividades(){
      const links=find('.nav-activity-link')
      const [a,b,c]=await links.allTextContents()
      await find('select').selectOption('top')
      assert.deepEqual(await links.allTextContents(),[b,a,c])
      const add=find('[data-nav-add]')
      await add.press('Enter')
      assert.equal(await add.getAttribute('aria-current'),'page')
      assert.equal(await find('.nav-activity[data-current] .nav-activity-link').textContent(),b)
      assert.equal(await links.first().getAttribute('aria-current'),null)
      assert.deepEqual(await links.allTextContents(),[b,a,c])
      await audit('new-activity')
      await links.first().press('Enter')
      assert.equal(await links.first().getAttribute('aria-expanded'),'true')
      assert.equal(await links.first().getAttribute('aria-current'),'page')
      await links.last().dragTo(links.nth(1))
      assert.deepEqual(await links.allTextContents(),[b,c,a])
      await links.nth(1).press('Alt+ArrowDown')
      assert.equal(await links.last().evaluate(el=>el===document.activeElement),true)
      await find('select').selectOption('list')
      assert.deepEqual(await links.allTextContents(),[a,b,c])
      await links.last().click()
      await find('.nav-session').last().click()
      assert.equal(await find('.nav-session').last().getAttribute('aria-current'),'page')
      const activity=find('.nav-activity[data-current]')
      const title=activity.locator('.nav-activity-link')
      const manage=activity.locator('[data-activity-manage]')
      await manage.click()
      assert.equal(await manage.getAttribute('aria-current'),'page')
      assert.equal(await title.getAttribute('aria-current'),null)
      await title.hover()
      await audit('manage-activity')
      await title.click()
      assert.equal(await title.getAttribute('aria-current'),'page')
      assert.equal(await title.getAttribute('aria-expanded'),'true')
      const transition=':root:active-view-transition-type(activity)'
      assert.equal(await links.first().evaluate((link,selector)=>{
        link.click()
        return !!document.querySelector(selector)
      },transition),false)
      assert.equal(await title.textContent(),a)
      assert.equal(await find('.nav-session').count(),1)
      await page.emulateMedia({reducedMotion:'no-preference'})
      assert.equal(await links.evaluateAll((links,selector)=>{
        links[2].click()
        links[1].click()
        return !!document.querySelector(selector)
      },transition),true)
      await page.waitForFunction(selector=>!document.querySelector(selector),transition)
      assert.equal(await title.textContent(),b)
      await page.emulateMedia({reducedMotion:'reduce'})
    },
    async trabalho(){
      assert.equal(await find('.window-caption').textContent(),'Mirai')
      assert.ok(await find('.window-brand img').evaluate(img=>{
        const logo=img.getBoundingClientRect()
        const bar=img.closest('.window-titlebar').getBoundingClientRect()
        return img.complete && img.naturalWidth>0 && !img.draggable && getComputedStyle(img).pointerEvents==='none' &&
          !img.closest('button,a,[role=button],[tabindex],[title]') && Math.abs(logo.y+logo.height/2-bar.y-bar.height/2)<0.5
      }))
      for(const selector of ['[data-nav-toggle]','[data-explorer-toggle]']){
        const button=find('.window-titlebar '+selector)
        const panel=find('#'+await button.getAttribute('aria-controls'))
        await button.press('Enter')
        await focused(selector)
        assert.equal(await button.getAttribute('aria-expanded'),'false')
        assert.equal(await panel.isVisible(),false)
        await button.press('Space')
        assert.equal(await panel.isVisible(),true)
      }
      const tabs=find('[role=tab]')
      const ids=await tabs.evaluateAll(nodes=>nodes.map(node=>node.id))
      assert.equal(await find('[role=tablist]').getAttribute('aria-owns'),ids.join(' '))
      await tabs.first().press('ArrowRight')
      await focused('[role=tab][aria-selected=true]')
      assert.equal(await page.evaluate(()=>document.activeElement.id),ids[1])
      await key('Delete')
      assert.equal(await tabs.count(),ids.length-1)
      const trigger=find('.tab-viewport .menu-trigger')
      assert.equal(await trigger.count(),0)
      await find('[data-open-many]').click()
      const active=find('[role=tab][aria-selected=true]')
      assert.equal(await active.textContent(),'WorkspaceTabs.tsx')
      await trigger.waitFor()
      await page.waitForFunction(()=>{
        const button=document.querySelector('#storybook-root [role=tab][aria-selected=true]')
        if(!button?.parentElement.nextElementSibling)return false
        const tab=button.parentElement.getBoundingClientRect()
        const strip=button.closest('.tab-strip').getBoundingClientRect()
        return tab.left>=strip.left-1 && tab.right<=strip.right+1 &&
          tab.width>button.parentElement.nextElementSibling.getBoundingClientRect().width
      })
      await trigger.press('Enter')
      const menu=find('.hidden-tabs:popover-open')
      const rows=menu.locator('.tab-menu-row')
      await rows.first().waitFor()
      await audit('hidden-tabs')
      const first=await rows.first().locator('strong').textContent()
      await key('ArrowDown')
      assert.ok(await rows.nth(1).locator('button:first-child').evaluate(button=>button===document.activeElement))
      await key('Home')
      await key('ArrowRight')
      await focused('.tab-menu-row > button:last-child')
      await key('Enter')
      await focused('.tab-menu-row > button:last-child')
      assert.equal(await tabs.count(),19)
      assert.ok(!(await tabs.allTextContents()).includes(first))
      assert.equal(await active.textContent(),'WorkspaceTabs.tsx')
      await key('Escape')
      await focused('.tab-viewport .menu-trigger')
      await trigger.click()
      await rows.last().locator('button:first-child').click()
      await focused('[role=tab][aria-selected=true]')
      assert.equal(await active.textContent(),'tsconfig.json')
      assert.equal(await menu.count(),0)
    },
    async menus(){
      const choice=find('[aria-haspopup=listbox]')
      await choice.click()
      await focused('[role=option][aria-selected=true]')
      await key('ArrowDown')
      await key('Enter')
      await focused('[aria-haspopup=listbox]')
      assert.equal(await choice.textContent(),'20')
      for(const trigger of ['[aria-haspopup="menu"]','button[data-action="text"]']){
        await find(trigger).click()
        await focused('[role=menuitem]:first-child')
        await key('ArrowDown')
        await focused('[role=menuitem]:last-child')
        await key('Home')
        await focused('[role=menuitem]:first-child')
        const viewport=page.viewportSize()
        await page.setViewportSize({width:200,height:132})
        await key('End')
        await focused('[role=menuitem]:last-child')
        await page.waitForFunction(()=>{
          const menu=document.querySelector('#storybook-root [role=menu]:popover-open')
          if(!menu)return false
          const box=menu.getBoundingClientRect()
          return box.left>=8 && box.top>=8 && box.right<=innerWidth-8 && box.bottom<=innerHeight-8
        })
        await page.setViewportSize(viewport)
        await audit('menu')
        await key('Escape')
        await focused(trigger)
      }
      await find('input[type=checkbox]').check()
      await find('button[data-action="text"]').click()
      await focused('.context-menu')
      await key('Tab')
      await find('.context-menu').waitFor({state:'detached'})
    },
    async confirmacao(){
      const trigger=find('button.danger').first()
      await trigger.click()
      await focused('dialog button:first-child')
      await key('Escape')
      await focused('button.danger')
      await trigger.click()
      await find('dialog button.danger').click()
      await focused('dialog h2')
      await key('Escape')
      await find('dialog [role=alert]').waitFor()
      await audit('confirmacao')
      await find('dialog button.danger').click()
      await find('dialog').waitFor({state:'detached'})
      assert(await trigger.isDisabled())
    },
    async preferencias(){
      const filter=find('.settings-detail input[type=search]')
      const bounds=()=>find('.settings-card').evaluate(card=>{
        const {x,width}=card.getBoundingClientRect()
        return [x,width]
      })
      const unfiltered=await bounds()
      assert.equal(await find('#font').getAttribute('aria-invalid'),'true')
      assert(await find('#font-error[role=alert]').isVisible())
      await filter.fill(await find('label[for="workbench.colorTheme"]').textContent())
      assert.equal(await find('#font').count(),0)
      assert.deepEqual(await bounds(),unfiltered)
      await filter.clear()
      await find('#font').fill('14')
      assert.equal(await find('#font').getAttribute('aria-invalid'),'false')
      const fontRow=find('[data-setting-key="font"]')
      const changedHeight=await fontRow.evaluate(row=>row.getBoundingClientRect().height)
      await find('[data-restore="font"]').click()
      assert.equal(await find('#font').inputValue(),'13')
      assert.equal(await fontRow.evaluate(row=>row.getBoundingClientRect().height),changedHeight)
      const theme=find('select[data-preference=theme]')
      assert.equal(await theme.locator('option').count(),6)
      await theme.selectOption('sumire-light')
      assert.equal(await theme.inputValue(),'sumire-light')
      const grouped=find('.choice-trigger')
      await grouped.click()
      await focused('[role=combobox]')
      const popup=find('.choice-popup:popover-open')
      const search=popup.getByRole('combobox')
      const rows=()=>popup.locator(':scope > :visible').evaluateAll(items=>items.map(item=>item.role))
      assert.deepEqual(await rows(),['combobox','listbox'])
      await search.fill('xyz')
      assert.deepEqual(await rows(),['combobox','status'])
      await search.fill('a')
      assert.equal(await popup.getByRole('option').count(),2)
      await key('ArrowDown')
      assert.deepEqual(await rows(),['combobox','listbox'])
      await audit('escolhas')
      await key('Escape')
      await focused('.choice-trigger')
      assert.equal(await grouped.getAttribute('value'),'a1')
      await grouped.click()
      await focused('[role=combobox]')
      assert.equal(await search.inputValue(),'')
      await key('ArrowDown')
      assert.equal(await find('[role=combobox]:visible').evaluate(el=>document.getElementById(el.getAttribute('aria-activedescendant')).textContent),'A2')
      await key('Enter')
      assert.equal(await grouped.getAttribute('value'),'a2')
    },
    async explorador(){
      const tabs=find('.explorer-tab')
      assert.equal(await tabs.count(),3)
      assert.equal(await find('.explorer-badge').textContent(),'99+')
      const panel=find('.right-sidebar')
      await panel.evaluate(el=>{el.style.width='238px'}) // 240px including the panel borders
      await page.evaluate(()=>document.fonts.ready)
      for(const tab of await tabs.all()){
        await tab.click()
        await tab.locator('.explorer-tab-label').waitFor({state:'visible'})
        assert.ok(await panel.evaluate(el=>{
          const last=el.querySelector('.explorer-tab:last-child').getBoundingClientRect()
          const icons=[...el.querySelectorAll('.explorer-tab-icon .icon')].map(icon=>icon.getBoundingClientRect())
          const gap=el.getBoundingClientRect().right-last.right
          return !el.querySelector('.explorer-heading > button') && gap>=4 && gap<=10 &&
            icons.every(icon=>icon.width===17 && icon.y===icons[0].y)
        }))
      }
      await tabs.first().press('End')
      await focused('.explorer-tab:last-child[aria-selected=true]')
      await key('Home')
      await focused('.explorer-tab:first-child[aria-selected=true]')
      assert.equal(await find('input[type=search]').count(),0)
      await tabs.first().click({button:'right'})
      await find('[role=menuitem]').first().click()
      await focused('input[type=search]')
      await key('Escape')
      await focused('.explorer-tab:first-child')
      assert.equal(await find('input[type=search]').count(),0)
      await key('Shift+F10')
      await find('[role=menuitem]').last().click()
      await focused('.explorer-tab:first-child')
      assert.ok(await find('[role=status]').textContent())
    },
    async redimensionamento(){
      const right=find('.explorer-resizer')
      const left=find('.sidebar-resizer')
      await right.press('Home')
      await focused('.explorer-resizer')
      assert.equal(await right.getAttribute('aria-valuenow'),'332')
      assert.equal(await left.getAttribute('aria-valuemax'),'400')
      await left.press('ArrowRight')
      assert.equal(await left.getAttribute('aria-valuenow'),'400')
    },
    async 'navegacao-e-painel'(){
      const current=find('.activity-rail [aria-current=page]')
      const panel=find('#'+await current.getAttribute('aria-controls'))
      const rail=find('.activity-rail')
      const position=await rail.boundingBox()
      assert.equal(await panel.evaluate(el=>getComputedStyle(el).position),'absolute')
      const handle=find('.sidebar-resizer')
      await handle.evaluate(el=>el.focus({preventScroll:true}))
      await key('ArrowRight')
      assert.equal(await handle.getAttribute('aria-valuenow'),'236')
      assert.deepEqual(await rail.boundingBox(),position)
      await current.press('Enter')
      await focused('.activity-rail [aria-current=page]')
      assert.equal(await current.getAttribute('aria-expanded'),'false')
      assert.equal(await panel.isVisible(),false)
      assert.deepEqual(await rail.boundingBox(),position)
      assert.equal(await find('.subscription-footer .usage-chip').isVisible(),true)
      await current.press('Space')
      assert.equal(await panel.isVisible(),true)
      await current.click()
      await find('.rail-settings').click()
      assert.equal(await find('.rail-settings').getAttribute('aria-expanded'),'true')
      assert.equal(await panel.isVisible(),true)
      await audit('rail-settings')
      await find('[aria-haspopup=dialog]').click()
      await focused('[data-panel-focus]')
      await key('Escape')
      await focused('[aria-haspopup=dialog]')
    },
    async conversa(){
      const draft=find('.chat-composer textarea')
      const send=find('.chat-composer [type=submit]')
      await draft.fill('Testes?')
      await send.click()
      await find('[role=alert]').waitFor()
      assert.equal(await draft.inputValue(),'Testes?')
      await send.press('Enter')
      await find('.assistant-bubble .chat-markdown strong').waitFor()
      assert.equal(await draft.inputValue(),'')
      assert(await send.isDisabled())
      assert.equal(await find('[role=alert]').count(),0)
      assert.equal(await find('.user-bubble').textContent(),'Testes?')
      assert.equal(await find('.assistant-bubble .assistant-author').textContent(),'Claude Code')
      const sent=await find('.user-bubble').boundingBox()
      const reply=await find('.assistant-bubble').boundingBox()
      assert(sent.x>reply.x && sent.x+sent.width>reply.x+reply.width)
      assert(sent.y+sent.height<=reply.y)
      assert(await find('.history-scroll').evaluate(el=>el.scrollWidth===el.clientWidth))
      await audit('conversa')
    },
    async catalogo(){
      const search=find('.picker-search input')
      await find('.picker-note[role=status]').waitFor()
      await search.fill('mini')
      await find('[data-effort=high]').click()
      assert.equal(await find('.picker-model-row[data-selected=true] strong').textContent(),'Mini')
      assert.doesNotMatch(await find('.picker-effort').textContent(),/Mini/)
      await find('.picker-footer button').click()
      assert.equal(await search.inputValue(),'mini')
      assert.equal(await find('.picker-model-row').count(),1)
      assert.equal(await find('[data-effort=high]').getAttribute('aria-checked'),'true')
      await search.fill('')
      const narrow=find('.picker-narrow-agents')
      const compact=await narrow.isVisible()
      const chatWidth=(await find('.conversation-body').boundingBox()).width
      assert.equal((await find('.picker-catalog').boundingBox()).width,chatWidth-24)
      assert.equal(compact,chatWidth<=555)
      const en=await page.evaluate(()=>document.documentElement.lang==='en')
      const listWidth=async()=>(await find('.picker-model-list').boundingBox()).width
      const width=await listWidth()
      if(compact)await narrow.click()
      await find('[data-filter=opencode]:visible').click()
      assert.equal(await find('.picker-model-row[data-selected=true]').count(),0)
      assert.equal(await find('.picker-effort').isVisible(),!compact)
      assert.equal(await find('.picker-model-prompt').isVisible(),compact)
      assert.equal(await find(compact?'.picker-model-prompt':'.picker-effort p').innerText(),en?'Choose a model':'Escolha um modelo')
      assert.equal(await listWidth(),width)
      await find('[data-model=plain] .picker-model-select').click()
      assert.equal(await find('.picker-effort p').innerText(),en?'Not available':'Não disponível')
      assert.equal(await listWidth(),width)
      await find('[data-model=fast] .picker-model-select').click()
      assert.equal(await find('[data-effort=low]').getAttribute('aria-checked'),'true')
      await audit('catalogo')
    },
    async 'controles-da-conversa'(){
      for(const selector of ['.fold-toggle','.tool-toggle']){
        await find(selector).press('Space')
        assert.equal(await find(selector).getAttribute('aria-expanded'),'true')
      }
      const checked=find('[role=radio][aria-checked=true]')
      assert.equal(await checked.getAttribute('data-effort'),'medium')
      for(const [arrow,expected] of [['ArrowRight','high'],['ArrowRight','low'],['ArrowLeft','high']]){
        await checked.press(arrow)
        await focused('[role=radio][aria-checked=true]')
        assert.equal(await checked.getAttribute('data-effort'),expected,arrow)
      }
    }
  }
  for(const name of Object.keys(interactions)){
    assert.equal(stories.filter(({id})=>storyName(id)===name).length,1,
      `Esperada uma história para ${name}. Confira npm run build:storybook.`)
  }
  try {
    for(const {id} of stories){
      const name=storyName(id)
      if(requested.length && !requested.includes(name))continue
      const scenario={id,width,height:800,locale,theme}
      const start=performance.now()
      console.log(width,id)
      try {
        await page.goto(`http://127.0.0.1:${server.address().port}/iframe.html?viewMode=story&id=${encodeURIComponent(id)}&globals=theme:${theme};locale:${locale}`)
        await find('> *').first().waitFor()
        await page.waitForFunction(([theme,locale])=>document.documentElement.dataset.theme===theme && document.documentElement.lang===locale,[theme,locale])
        await page.evaluate(()=>document.fonts.ready)
        await page.addScriptTag({content:axe.source})
        await audit(id)
        if(Object.hasOwn(interactions,name))await interactions[name]()
        assert.deepEqual(issues,[])
        scenario.status='pass'
      } catch(error) {
        scenario.status='fail'
        if(issues.length)console.error(issues)
        throw new Error(`${id} ${width}px ${locale} ${theme}`,{cause:error})
      } finally {
        results.push({...scenario,durationMs:Math.round(performance.now()-start)})
      }
    }
  } finally {
    await page.close()
  }
}

try {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const runs=await Promise.allSettled([runVariant(320,'en','dark'),runVariant(1200,'pt-BR','light')])
  const failures=runs.filter(run=>run.status==='rejected').map(run=>run.reason)
  if(failures.length)throw new AggregateError(failures,'Falha no catálogo de interface')
} finally {
  server.close()
  await browser.close()
  await mkdir('dist/qa',{recursive:true})
  await writeFile('dist/qa/ui.json',`${JSON.stringify(results,null,2)}\n`)
}

import { fork, spawn } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { once } from 'node:events'
import electron from 'electron'
import { build } from 'esbuild'

export async function buildFixtures() {
  const common = { bundle: true, platform: 'node', target: 'node24', packages: 'external' }
  await build({ ...common, format: 'esm', entryPoints: ['apps/desktop/test/fixture-service.mjs'], outfile: 'dist/desktop-test-service.mjs' })
  await build({ ...common, entryPoints: ['apps/desktop/test/desktop-host.cjs'], outfile: 'dist/desktop-test-host.cjs' })
  await build({ ...common, packages:'bundle', external:['electron'],
    entryPoints: ['apps/desktop/test/platform-preload.cjs'], outfile: 'dist/desktop-test-preload.cjs' })
}

function ready(child) {
  const controller = new AbortController()
  const options = { signal: AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]) }
  return Promise.race([
    once(child, 'message', options).then(([message]) => message),
    once(child, 'exit', options).then(([code]) => { throw Error(`Test process exited: ${code}`) }),
  ]).finally(() => controller.abort())
}

async function quitChild(child){
  if(child.pid===undefined)return
  if(child.exitCode!==null||child.signalCode!==null){
    if(child.exitCode!==0)throw Error(`Fixture ${child.pid} exited: ${child.exitCode??child.signalCode}`)
    return
  }
  const controller=new AbortController()
  const exit=once(child,'exit',{signal:controller.signal})
  try{
    const timeout=AbortSignal.timeout(10000)
    const result=await Promise.race([
      exit,
      once(timeout,'abort',{signal:controller.signal}).then(()=>{throw Error(`Fixture ${child.pid} did not quit within 10 s`)}),
      new Promise((_,reject)=>child.send({action:'quit'},error=>{if(error)reject(error)})),
    ])
    if(result[0]!==0)throw Error(`Fixture ${child.pid} exited: ${result[0]??result[1]}`)
  }catch(error){
    if(child.exitCode===null&&child.signalCode===null){
      const killed=once(child,'exit',{signal:AbortSignal.timeout(5000)})
      child.kill('SIGKILL')
      await killed
    }
    throw error
  }finally{controller.abort()}
}

export async function desktop(t,agents='scripted',{locale='pt-BR',updates=false,secondaryAgents,navigatorPlatform,linuxReveal,visible=false,detectionPending,catalogPending,catalogClock,freshProfile=false,startHome=false,environmentUnavailable=false}={}) {
  const temp = process.platform === 'win32' ? await realpath(tmpdir()) : tmpdir()
  const dir = await mkdtemp(join(temp, 'mirai-desktop-test-'))
  const children = []
  t.after(async () => {
    const failures=[]
    for(const child of children.toReversed()){
      try{await quitChild(child)}catch(error){failures.push(error)}
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
    if(failures.length)throw new AggregateError(failures,'Fixture teardown failed')
  })
  const stdio = ['ignore', 'inherit', 'inherit', 'ipc']
  if(environmentUnavailable)await writeFile(join(dir,'environment-unavailable'),'')
  if(detectionPending)await writeFile(join(dir,`segurar-deteccao-${detectionPending}`),'')
  if(catalogPending)await writeFile(join(dir,`segurar-catalogo-${catalogPending}`),'')
  if(catalogClock!==undefined)await writeFile(join(dir,'catalog-clock'),String(catalogClock))
  const graphicalHost={}
  if(linuxReveal==='probe' || linuxReveal==='missing'){
    const bin=join(dir,'desktop-bin')
    await mkdir(bin)
    graphicalHost.PATH=bin
    if(linuxReveal==='probe'){
      await writeFile(join(bin,'xdg-open'),'#!/bin/sh\nprintf "%s\\t%s\\t%s\\t%s\\n" "$1" "$DISPLAY" "$DBUS_SESSION_BUS_ADDRESS" "$GTK_THEME" >> "$MIRAI_FIXTURE_GIO_LOG"\n',{mode:0o700})
      graphicalHost.PATH=[bin,process.env.PATH].filter(Boolean).join(delimiter)
      graphicalHost.MIRAI_FIXTURE_GIO_LOG=join(dir,'gio.log')
    }
  }
  const oldSession=linuxReveal ? {DISPLAY:':9797',WAYLAND_DISPLAY:'old-session',
    DBUS_SESSION_BUS_ADDRESS:'unix:path=/tmp/mirai-test-previous-session',GTK_THEME:'Adwaita'} : {}
  function startService(path,mode,environmentId,restart=false) {
    const service=fork('dist/desktop-test-service.mjs',[path],{stdio,execArgv:[],
      env:{...process.env,...oldSession,MIRAI_DESKTOP_TEST_AGENTS:mode,MIRAI_FIXTURE_ENVIRONMENT:environmentId,MIRAI_FIXTURE_HOME:startHome?'1':'',MIRAI_FIXTURE_RESTART:restart?'1':''}})
    children.push(service)
    return {service,ready:ready(service)}
  }
  let primary=startService(dir,agents,'test')
  const {scope}=await primary.ready
  let secondary
  if(secondaryAgents){
    const directory=join(dir,'secondary')
    await mkdir(directory)
    secondary={dir:directory,...await startService(directory,secondaryAgents,'secondary').ready}
  }
  let host
  let next = 0
  const pending = new Map()
  async function launch() {
    // On scaled Windows displays the offscreen viewport can round up by one pixel.
    const scale = process.platform === 'win32' ? ['--force-device-scale-factor=1'] : []
    host = spawn(electron, ['dist/desktop-test-host.cjs', ...scale, dir], {stdio,env:{...process.env,...graphicalHost,MIRAI_FIXTURE_UPDATES:updates?'1':'',
      MIRAI_FIXTURE_LINUX_REVEAL:linuxReveal??'',MIRAI_FIXTURE_VISIBLE:visible?'1':'',
      MIRAI_FIXTURE_LOCALE:locale??'',MIRAI_FIXTURE_FRESH_PROFILE:freshProfile?'1':'',MIRAI_FIXTURE_SECONDARY:secondary?.dir??'',MIRAI_FIXTURE_PLATFORM:navigatorPlatform??''}})
    children.push(host)
    await ready(host)
    host.on('message', ({ id, result, error }) => {
      const job = pending.get(id)
      if (error) job?.reject(Error(error))
      else job?.resolve(result)
      pending.delete(id)
    })
    host.once('exit', code => {
      for (const job of pending.values()) job.reject(Error(`Electron exited: ${code}`))
      pending.clear()
    })
  }
  await launch()
  const restart = async () => {
    await quitChild(host)
    await launch()
  }
  const stopService=()=>quitChild(primary.service)
  const resumeService=async()=>{primary=startService(dir,agents,'test',true);await primary.ready}
  const restartService=async()=>{
    await quitChild(host)
    const previous=primary.service.pid
    await quitChild(primary.service)
    primary=startService(dir,agents,'test',true)
    await primary.ready
    await launch()
    return {previous,current:primary.service.pid}
  }
  const rpc = (action, value) => new Promise((resolve, reject) => {
    const id = ++next
    pending.set(id, { resolve, reject })
    host.send({ id, action, value },error=>{if(error){pending.delete(id);reject(error)}})
  })
  return {
    updates:value=>rpc('updates',value),
    folders:paths=>rpc('folders',paths),
    fileRequests:action=>rpc('fileRequests',action),
    tabSaveGate:action=>rpc('tabSaveGate',action),
    paintKey:options=>rpc('paintKey',options),versions:()=>rpc('versions'),
    blockNetwork:()=>rpc('blockNetwork'), secondWindow:()=>rpc('secondWindow'), secondEvaluate:source=>rpc('secondEval',source), secondEval:(fn,...args)=>rpc('secondEval',`(${fn.toString()})(...${JSON.stringify(args)})`),
    scope, dir, stopService,resumeService, probe: source => rpc('probe',source), secondary, restart,restartService, chord:key=>rpc('chord',key), menu:()=>rpc('menu'), menuShortcuts:()=>rpc('menuShortcuts'), menuKey:key=>rpc('menuKey',key), evaluate: source => rpc('eval', source), eval: (fn, ...args) => rpc('eval', `(${fn.toString()})(...${JSON.stringify(args)})`),
    pointer:event=>rpc('pointer',event),
    wheel: (x,y,deltaX,deltaY) => rpc('pointer',{type:'mouseWheel',x,y,deltaX,deltaY}),
    clickAt: (x,y,count=1,button='left') => rpc('clickAt',{x,y,count,button}), selectAll: () => rpc('selectAll'),
    moveAt: (x,y) => rpc('pointer',{type:'mouseMoved',x,y}),
    x11WindowId: () => rpc('x11WindowId'),
    async drag(from,to) {
      const press={button:'left',buttons:1,clickCount:1}
      await rpc('pointer',{type:'mousePressed',...press,...from})
      await rpc('pointer',{type:'mouseMoved',...press,x:(from.x+to.x)/2,y:(from.y+to.y)/2})
      await rpc('pointer',{type:'mouseMoved',...press,...to})
      await rpc('pointer',{type:'mouseReleased',...press,buttons:0,...to})
    },
    dropAt:(x,y,items)=>rpc('dropAt',{x,y,items}), pixels:rect=>rpc('pixels',rect), clipboardText:()=>rpc('clipboardText'),
    resize: size => rpc('resize',size), emulateTouch: enabled=>rpc('emulateTouch',enabled), capture: path => rpc('capture', path), sends: options => rpc('sends', options), type: text => rpc('type', text), key: key => rpc('key', key), reload: () => rpc('reload'),
  }
}

export function waitUntil(predicate, ...args) {
  const start = performance.now()
  return new Promise((resolve, reject) => {
    function check() {
      let value
      try {
        value = predicate(...args)
      } catch (error) {
        reject(error)
        return
      }
      if (value) resolve(true)
      else if (performance.now() - start > 8000) {
        const state = { width: innerWidth, height: innerHeight, scale: devicePixelRatio,
          focus: document.activeElement?.tagName, dialogs: document.querySelectorAll('dialog[open]').length,
          ready: document.readyState, language: document.documentElement.lang }
        reject(Error(`Timed out waiting for ${predicate} · ${JSON.stringify(state)}`))
      }
      else requestAnimationFrame(check)
    }
    check()
  })
}

export const waitFor = (page, fn, ...args) => page.evaluate(`(${waitUntil.toString()})((${fn.toString()}), ...${JSON.stringify(args)})`)

// Tests which need a real file explicitly perform the first save of its temporary editor.
export async function firstFileSave(page){
  await waitFor(page,()=>JSON.parse(document.querySelector('.workspace-tabs[data-focused=true] .workspace-tab[data-selected=true]')?.dataset.tabKey??'[]')[0]==='untitled' &&
    document.querySelector('.workspace-pane-content[data-focused=true] .file-view .monaco-editor [role=textbox]'))
  await page.eval(()=>document.querySelector('.workspace-pane-content[data-focused=true] .file-view .monaco-editor [role=textbox]').focus())
  await page.chord('Mod+S')
  await waitFor(page,()=>document.querySelector('.new-file-form input:focus')?.value)
}
export async function saveNewFile(page){
  await firstFileSave(page)
  await page.eval(()=>document.querySelector('.new-file-form').requestSubmit())
  await waitFor(page,()=>!document.querySelector('.new-file-form') &&
    JSON.parse(document.querySelector('.workspace-tabs[data-focused=true] .workspace-tab[data-selected=true]')?.dataset.tabKey??'[]')[0]==='file')
}

export async function newTab(page, label) {
  await page.eval(() => document.querySelector('button[aria-label="Nova aba"]').click())
  await waitFor(page, () => document.querySelector('.new-tab-menu [role=menuitem]'))
  await page.eval(label => [...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el => el.textContent === label).click(), label)
  if(label==='Novo arquivo'){
    await saveNewFile(page)
  }
}

// Monaco animates wheel scrolling. Never compare a restored tab with an intermediate frame.
export async function scrollEditor(page, selector, deltaY) {
  await waitFor(page, selector => {
    const editor = document.querySelector(selector)
    const slider = editor?.querySelector('.scrollbar.vertical .slider')
    const rect = editor?.getBoundingClientRect()
    return slider?.offsetHeight > 0 && slider.offsetHeight < rect.height &&
      editor.contains(document.elementFromPoint(rect.left + 80, rect.top + 80))
  }, selector)
  const [x, y] = await page.eval(selector => {
    const rect = document.querySelector(selector).getBoundingClientRect()
    return [rect.left + 80, rect.top + 80]
  }, selector)
  await page.wheel(x, y, 0, deltaY)
  return page.eval(async selector => {
    const start = performance.now()
    let previous = 0, stable = 0
    while (stable < 4) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const current = parseFloat(document.querySelector(selector + ' .scrollbar.vertical .slider')?.style.top)
      stable = current > 0 && current === previous ? stable + 1 : 0
      previous = current
      if (performance.now() - start > 8000) throw Error('Rolagem não estabilizou em ' + selector + ': ' + current)
    }
    return previous
  }, selector)
}

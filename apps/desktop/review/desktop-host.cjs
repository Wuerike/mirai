const {updateWindowIcon}=require('../src/windowIcon.ts')
const {registerUpdateIpc}=require('../src/updates/ipc.ts')
const {updateFixture}=require('./update-fixture.cjs')
const {measurePaint}=require('./paint.cjs')
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu } = require('electron')
const {confirmWindowClose}=require('../src/closeWindow.ts')
const { resolve, join } = require('node:path')
const { writeFile } = require('node:fs/promises')
const { appendFileSync, existsSync } = require('node:fs')
const { appError } = require('@mirai/contracts')
const { desktopLocale,menuBindings,runMenuCommand } = require('../src/menu.ts')
const { focusWindow, Gateway, windowOptions } = require('../src/gateway.ts')
const { LineClient, discover } = require('../../service/src/client.ts')
const { revealFolder } = require('../../service/src/environment/native.ts')

async function start() {
  const dir = process.argv.at(-1)
  app.setPath('userData', join(dir, 'electron'))
  await app.whenReady()
  const language = desktopLocale(app.getPath('userData'),process.env.MIRAI_FIXTURE_LOCALE)
  const {Preferences}=require("../src/preferences.ts")
  const {replaceProfileFile}=require("../src/profileFiles.ts")
  const prefs=new Preferences(app.getPath("userData"),()=>{for(const win of BrowserWindow.getAllWindows())win.webContents.send("preferences:changed")},async(path,base,next)=>{
    if(existsSync(join(dir,'fail-preference-save'))&&/[/\\](settings|keybindings)\.json$/.test(path)||existsSync(join(dir,'fail-preference-keys'))&&/[/\\]keybindings\.json$/.test(path)){
      await new Promise(resolve=>setTimeout(resolve,600))
      throw Error('write failed')
    }
    return replaceProfileFile(path,base,next)
  })
  const {PreferenceExports}=require('../src/preferenceExports.ts')
  const exportsManager=new PreferenceExports(app.getPath('userData'),async filename=>{
    if(existsSync(join(dir,'cancel-export')))return
    if(existsSync(join(dir,'fail-export')))throw Object.assign(Error('private'),{code:'EACCES'})
    await require('node:fs/promises').mkdir(join(dir,'exports'),{recursive:true})
    return join(dir,'exports',filename)
  })
  ipcMain.handle('preferences:export',async(_,doc,text,id)=>{
    const result=await exportsManager.save(doc,text,id)
    if(existsSync(join(dir,'lose-export')))throw Error('reply lost')
    return result
  })
  ipcMain.handle('preferences:exportStatus',(_,id)=>existsSync(join(dir,'fail-export-status'))?{status:'unknown'}:exportsManager.status(id))
  ipcMain.handle('preferences:defaults',(_,settings,keys)=>{if(existsSync(join(dir,'fail-defaults')))throw Error('defaults unavailable');return prefs.writeDefaults(settings,keys)})
  ipcMain.handle("preferences:firstUse",(_,legacy)=>{
    if(existsSync(join(dir,'fail-first-use')))throw Error('SECRET /private-folder/first-use.json')
    return prefs.firstUse(legacy===true||!process.env.MIRAI_FIXTURE_FRESH_PROFILE)
  })
  ipcMain.handle("preferences:finishFirstUse",(_,status)=>prefs.finishFirstUse(status))
  ipcMain.handle("preferences:open",(_,settings,keys,initialize)=>{
    if(existsSync(join(dir,'fail-preference-open')))throw Error('SECRET /private-folder/settings.json')
    return prefs.open(settings,keys,initialize)
  })
  ipcMain.handle("preferences:save",(_,doc,base,next)=>prefs.save(doc,base,next))
  ipcMain.handle("preferences:pair",(_,base,next,strict)=>prefs.savePair(base,next,strict===true))
  app.once("will-quit",()=>prefs.close())
  const navigatorPlatform=process.env.MIRAI_FIXTURE_PLATFORM
  const preload=navigatorPlatform ? 'dist/desktop-test-preload.cjs' : 'dist/desktop/preload.cjs'
  const options = windowOptions(resolve(preload),language.value,language.defaultLocale)
  if(navigatorPlatform)options.webPreferences.additionalArguments.push(`--mirai-fixture-platform=${navigatorPlatform}`)
  const visible=process.env.MIRAI_FIXTURE_VISIBLE==='1'
  const nativeFrame=visible && process.env.MIRAI_PACK_NATIVE_FRAME==='1'
  const window = new BrowserWindow({ ...options, show: visible, ...(visible && {x:0,y:0,frame:nativeFrame}),
    webPreferences: { ...options.webPreferences, backgroundThrottling: false, offscreen: !visible } })
  window.setMenuBarVisibility(false)
  // Windows can clamp the initial bounds to the runner's display.
  if(!visible)window.setContentSize(options.width,options.height)
  const icons = {}
  ipcMain.handle('mirai:focusWindow',event=>focusWindow(BrowserWindow.fromWebContents(event.sender)))
  if (process.platform === 'win32') {
    const setIcon = window.setIcon.bind(window)
    const setDetails = window.setAppDetails.bind(window)
    window.setIcon = path => { setIcon(path); icons.image = path }
    window.setAppDetails = details => { setDetails(details); icons.taskbar = details.appIconPath }
  }
  ipcMain.handle('mirai:titleBarColors',(event,color,symbolColor,theme)=>{
    if(existsSync(join(dir,'fail-title-colors')))throw Error('SECRET /private-folder/colors')
    if(process.platform!=='darwin')BrowserWindow.fromWebContents(event.sender)?.setTitleBarOverlay({color,symbolColor})
    updateWindowIcon(BrowserWindow.fromWebContents(event.sender),theme,resolve('dist/desktop/icons'))
  })
  window.webContents.setFrameRate(60)
  const environment=(id,path)=>({id,connect:async()=>{
    if (existsSync(join(path,'restart-declined'))) throw appError('reopenMiraiToRestartTheServiceAndApply')
    const socket = await discover(path,true)
    if(!socket)throw appError("serviceDisconnected")
    return new LineClient(socket, socket)
  }})
  const environments=[environment('test',dir)]
  if(process.env.MIRAI_FIXTURE_LINUX_REVEAL)environments[0].reveal=revealFolder
  if(process.env.MIRAI_FIXTURE_SECONDARY)environments.push(environment('secondary',process.env.MIRAI_FIXTURE_SECONDARY))
  const api = new Gateway(environments)
  let otherConnection
  const streams = new Map()
  const updates = process.env.MIRAI_FIXTURE_UPDATES ? updateFixture(dir,app.getPath('userData')) : undefined
  registerUpdateIpc(ipcMain,()=>streams,updates?.controller)
  app.once('before-quit',()=>{
    updates?.controller.dispose()
    for(const stop of streams.values())stop()
    streams.clear()
    otherConnection?.dispose()
    api.dispose()
  })
  let pickedFolders=[]
  ipcMain.handle('mirai:pickFolders',()=>existsSync(join(dir,'folder-picker-linux'))
    ? {code:'installZenityToSelectFolders',args:[]}:pickedFolders)
  let sends = {}
  let fileRequests
  let traceWatchReplies=false, fileSequence=0
  let pauseTabSave=false, resumeTabSave
  ipcMain.handle('mirai:command', async (_event, request) => {
    if(request.action==='catalog.list'&&existsSync(join(dir,'catalog-read-failure'))){
      appendFileSync(join(dir,'catalog-read-refusals'),'refused\n')
      return {ok:false,error:'EACCES: SECRET /private-folder/catalog'}
    }
    if(request.action==='draft.list'&&existsSync(join(dir,'draft-list-failure')))return {ok:false,error:'SECRET /private/notes.txt'}
    if(request.action==='draft.put'&&existsSync(join(dir,'draft-storage-full')))
      return {ok:false,error:'ENOSPC /private-folder/',issue:{code:'draftStorageFull',args:[]}}
    if(request.action==='terminal.languages'&&existsSync(join(dir,'fail-terminal-languages')))return {ok:false,error:'SECRET /private-folder/'}
    if(request.action==='tabs.read'&&existsSync(join(dir,'tab-read-failure')))return {ok:false,error:'SECRET'}
    if(['providers.detect','providers.status'].includes(request.action)&&existsSync(join(dir,'agent-detection-failure')))return {ok:false,error:'Falha de detecção no ensaio'}
    if(request.action==='desktop.environments'&&existsSync(join(dir,'environment-unavailable')))return {ok:false,error:'Ambiente indisponível no ensaio'}
    if(request.action==='session.resume'&&existsSync(join(dir,'session-resume-failure')))
      return {ok:false,error:'Retomada interrompida no ensaio'}
    if (request.action==='usage.read' && existsSync(join(dir,'usage-error-'+request.payload.provider)))
      return {ok:false,error:'Conexão de uso interrompida no ensaio'}
    if(request.action==='files.list'&&request.payload.recursive&&existsSync(join(dir,'mention-list-failure'))){
      await new Promise(resolve=>setTimeout(resolve,300))
      return {ok:false,error:'Falha de menções no ensaio'}
    }
    const fileRequest=fileRequests && ['files.watch','files.list','draft.read','files.reveal','git.status','github.pr'].includes(request.action)
      ? {action:request.action,target:request.target,payload:request.payload}
      : undefined
    if(fileRequest){
      if(traceWatchReplies)fileRequest.sent=++fileSequence
      fileRequests.push(fileRequest)
    }
    if(request.action==='tabs.save' && pauseTabSave){
      pauseTabSave=false
      await new Promise(resolve=>{resumeTabSave=resolve})
    }
    if (request.action === 'chat.send') {
      if (sends.invalidTitle) return api.commandResult({...request,action:'workspace.preview',payload:{}})
      if (typeof sends.externalError==='string') return {ok:false,error:sends.externalError}
      if (sends.delay) await new Promise(resolve => setTimeout(resolve, sends.delay))
      if (sends.fail) { sends.fail = false; throw Error('Conexão interrompida no ensaio') }
      if (sends.repeat) await api.request(request, language.value)
    }
    const response=await api.commandResult(request, language.value)
    const commandReplies=join(dir,'native-command-replies')
    if(request.action==='chat.commands'&&existsSync(commandReplies))
      appendFileSync(commandReplies,JSON.stringify({
        sessionId:request.target.sessionId,ok:response.ok,...response.ok&&response.result.context,
      })+'\n')
    if(fileRequest?.sent){
      fileRequest.received=++fileSequence
      if(response.ok)fileRequest.reply=response.result
    }
    return response
  })
  ipcMain.handle('mirai:menuKeys',(_event,value)=>language.keys(value))
  ipcMain.handle('mirai:menuFocus',(event,value)=>event.sender.setIgnoreMenuShortcuts(value===true))
  ipcMain.handle('mirai:menuBindings',()=>menuBindings())
  ipcMain.handle('mirai:runMenuCommand',(event,role)=>runMenuCommand(role,event.sender))
  ipcMain.handle('mirai:setLocale',(_event,value)=>{
    if(existsSync(join(dir,'fail-native-locale')))throw Error('SECRET /private-folder/locale')
    return language.set(value)
  })
  ipcMain.handle('mirai:subscribe', (event, id, env, after) => {
    streams.set(id, api.subscribe(env, after, update => { if(!event.sender.isDestroyed())event.sender.send(`mirai:stream:${id}`, update) }))
  })
  ipcMain.handle('mirai:unsubscribe', (_event, id) => { streams.get(id)?.(); streams.delete(id) })
  window.webContents.debugger.attach()
  const debug = (method, args) => window.webContents.debugger.sendCommand(method, args)
  async function press(value){
    const code = value === ' ' ? 'Space' : ['Enter','Escape'].includes(value) ? value : `Key${value.toUpperCase()}`
    const virtual = value === 'Enter' ? 13 : value === 'Escape' ? 27 : value.toUpperCase().charCodeAt(0)
    const key = { key: value, code, windowsVirtualKeyCode: virtual }
    await debug('Input.dispatchKeyEvent', { ...key, type: 'keyDown', text: value === 'Enter' ? '\r' : value === 'Escape' ? '' : value })
    await debug('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
  }
  let secondWindow
  process.on('message', async ({ id, action, value }) => {
    if (action === 'quit') {
      await prefs.drain()
      app.quit()
      return
    }
    try {
      let result
      if(action==='otherConnection'){
        otherConnection??=new Gateway(environments)
        result=await otherConnection.request(value,language.value)
      }
      if (action === 'updates') result = await updates.control(value)
      if(action==='menuShortcuts'||action==='menuKey'){
        const leaves=menu=>menu.items.flatMap(item=>item.submenu?leaves(item.submenu):item.role?[item]:[])
        const items=leaves(Menu.getApplicationMenu())
        const key=item=>item.userAccelerator??item.accelerator??''
        if(action==='menuShortcuts')result=items.map(item=>({role:item.role,label:item.label,accelerator:key(item),registered:item.registerAccelerator}))
        else{
          const item=items.find(i=>key(i)===value && i.enabled && i.registerAccelerator!==false)
          if(item)item.click({},window,window.webContents)
          result=item?.role??null
        }
      }
      if(action==='menu')result=Menu.getApplicationMenu().items.map(item=>({label:item.label,items:item.submenu.items.map(i=>i.label)}))
      if (action === 'probe') {
        const probe = new BrowserWindow({show:false, webPreferences:{sandbox:true,offscreen:true}})
        try {
          await probe.loadURL('about:blank')
          result = await probe.webContents.executeJavaScript(value)
        } finally { probe.destroy() }
      }
      if(action==='blockNetwork')window.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_details,callback)=>callback({cancel:true}))
      if(action==='blockMarkdownEditor'){
        await debug('Network.enable')
        await debug('Network.setCacheDisabled',{cacheDisabled:value})
        await debug('Network.setBlockedURLs',{urls:value?['*MarkdownEditor-*.js*']:[]})
      }
      if (action === 'minimize') window.minimize()
      if (action === 'eval') result = await window.webContents.executeJavaScript(value, true)
      if (action === 'secondWindow') {
        secondWindow = new BrowserWindow({...options,show:false,webPreferences:{...options.webPreferences,backgroundThrottling:false,offscreen:true}})
        await secondWindow.loadFile(resolve('dist/ui/index.html'))
      }
      if (action === 'secondEval') result = await secondWindow.webContents.executeJavaScript(value,true)
      if(action==='emulateTouch')await debug('Emulation.setTouchEmulationEnabled',{enabled:value,maxTouchPoints:1})
      if(action==='emulateForcedColors')await debug('Emulation.setEmulatedMedia',{
        features:value?[{name:'forced-colors',value:'active'}]:[]
      })
      if (action === 'resize') {
        if(process.env.MIRAI_PACK_CAPTURES)window.setMinimumSize(Math.min(value[0],options.minWidth),Math.min(value[1],options.minHeight))
        if(nativeFrame)window.setSize(...value)
        else window.setContentSize(...value)
        if(visible)window.setPosition(0,0)
      }
      if(action==='windowIcons')result=icons
      if(action==='x11WindowId')result=window.getNativeWindowHandle().readUInt32LE(0)
      if(action==='closeProbe'){
        const boxes=[],responses=[]
        const driver={showMessageBox:async(parent,options)=>{
          if(parent!==window||boxes.length>=8)throw Error('Unexpected close prompt')
          const index=boxes.push(options)-1
          const answer=index===value.nativeIndex
            ? await dialog.showMessageBox(parent,{...options,signal:AbortSignal.timeout(12000)})
            : {response:value.choices[index]??0}
          responses.push(answer.response)
          return answer
        }}
        const allowed=await confirmWindowClose(window,driver,clipboard,language.value,()=>prefs.drain())
        result={allowed,boxes,responses}
      }
      if (action === 'folders') pickedFolders=value
      if (action === 'sends') sends = value
      if (action === 'fileRequests') {
        if (value==='start' || value==='trace'){
          fileRequests=[]
          traceWatchReplies=value==='trace'
          fileSequence=0
        }
        else result=fileRequests
      }
      if (action === 'tabSaveGate'){
        if(value==='pause')pauseTabSave=true
        if(value==='waiting')result=!!resumeTabSave
        if(value==='resume'){resumeTabSave?.();resumeTabSave=undefined;pauseTabSave=false}
      }
      if (action === 'type') await debug('Input.insertText', { text: value })
      if(action==='chord'){
        const parts=value.split('+'),name=parts.pop(),key=name==='Space'?' ':name.length===1?name.toLowerCase():name
        const code=/^[a-z]$/i.test(name)?'Key'+name.toUpperCase():/^\d$/.test(name)?'Digit'+name:name
        const virtual=({Space:32,Enter:13,Escape:27,Tab:9,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,PageUp:33,PageDown:34,
          Home:36,End:35,Backspace:8,Delete:46})[name]??(/^F\d+$/.test(name)?111+Number(name.slice(1)):name.toUpperCase().charCodeAt(0))
        const modifiers=parts.reduce((v,p)=>v|({Ctrl:2,Cmd:4,Alt:1,Shift:8,Mod:process.platform==='darwin'?4:2}[p]??0),0)
        const event={key,code,windowsVirtualKeyCode:virtual,modifiers}
        await debug('Input.dispatchKeyEvent',{...event,type:'rawKeyDown'})
        await debug('Input.dispatchKeyEvent',{...event,type:'keyUp'})
      }
      if(action==='key')await press(value)
      if(action==='paintKey')result=await measurePaint(window.webContents,press,value)
      if(action==='versions')result=process.versions
      if (action === 'pointer') await debug('Input.dispatchMouseEvent', value)
      if (action === 'dropAt') {
        const {x,y,items}=value
        for (const type of ['dragEnter','dragOver','drop'])
          await debug('Input.dispatchDragEvent',{type,x,y,data:{items,dragOperationsMask:1}})
      }
      if (action === 'clickAt') {
        for (let clickCount=1; clickCount<=value.count; clickCount++) {
          const point={x:value.x,y:value.y,button:value.button,clickCount}
          await debug('Input.dispatchMouseEvent',{...point,type:'mousePressed'})
          await debug('Input.dispatchMouseEvent',{...point,type:'mouseReleased'})
        }
      }
      if (action === 'selectAll') {
        const key={key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:process.platform==='darwin'?4:2}
        await debug('Input.dispatchKeyEvent',{...key,type:'rawKeyDown'})
        await debug('Input.dispatchKeyEvent',{...key,type:'keyUp'})
      }
      if (action === 'capture') {
        const {path,rect}=typeof value==='string'?{path:value,rect:undefined}:value
        await writeFile(path,(await window.webContents.capturePage(rect)).toPNG())
      }
      if (action === 'pixels') result=(await window.webContents.capturePage(value)).toBitmap().toString('base64')
      if (action === 'clipboardText') result=await clipboard.readText()
      if (action === 'reload') {
        for (const stop of streams.values()) stop()
        streams.clear()
        await window.loadFile(resolve('dist/ui/index.html'))
      }
      process.send({ id, result })
    } catch (error) { process.send({ id, error: error.message }) }
  })
  await window.loadFile(resolve('dist/ui/index.html'))
  process.send({ ready: true })
}
start().catch(err => { console.error(err); app.exit(1) })
process.once('disconnect', () => app.quit())

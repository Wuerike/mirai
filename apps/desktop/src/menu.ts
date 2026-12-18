import { BrowserWindow, Menu, type MenuItem, type MenuItemConstructorOptions, type WebContents } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalogs, resolveLocale, type Locale } from '@mirai/contracts'

// Electron normalizes roles to lowercase, including roles used by saved shortcuts.
type MenuKey = keyof typeof catalogs.en.menu
const menuKeyByRole = new Map((Object.keys(catalogs.en.menu) as MenuKey[]).map(key =>
  [key === 'deleteItem' ? 'delete' : key.toLowerCase(), key] as const))

let factory:Menu|undefined
export function menuBindings(){
  const result:{role:string;label:string;accelerator:string;registered:boolean}[]=[]
  function read(items:MenuItem[]){
    for(const item of items){
      if(item.submenu){read(item.submenu.items);continue}
      if(!item.role || item.type==='separator')continue
      const accelerator=item.userAccelerator??item.accelerator??''
      result.push({role:item.role.toLowerCase(),label:item.label,accelerator,registered:item.registerAccelerator!==false})
    }
  }
  read(factory?.items??[])
  return result
}
export function installMenu(language:Locale,keys:Record<string,string>={}) {
  const labels = catalogs[language].menu
  const base=Menu.buildFromTemplate([{role:'fileMenu'},{role:'editMenu'},{role:'viewMenu'},
    {id:'window',label:labels.window,submenu:[{role:'minimize'},{role:'zoom'}]}])
  function item(source:MenuItem):MenuItemConstructorOptions {
    if(source.type==='separator')return {type:'separator'}
    const key=source.role?.toLowerCase() || source.id || source.label.toLowerCase()
    const menuKey = menuKeyByRole.get(key)
    const nativeLabel = menuKey ? labels[menuKey] : source.label
    const label = key === 'quit' && process.platform === 'win32' ? catalogs[language].ui.windowsExit : nativeLabel
    return {id:source.id,role:source.role,label,type:source.type,registerAccelerator:source.registerAccelerator,
      ...(source.submenu && {submenu:source.submenu.items.map(item)})}
  }
  factory=Menu.buildFromTemplate(base.items.map(item))
  function configured(source:MenuItem):MenuItemConstructorOptions{
    const view=item(source),role=source.role?.toLowerCase()
    if(source.submenu)return {...view,submenu:source.submenu.items.map(configured)}
    if(role&&Object.hasOwn(keys,role))return {...view,accelerator:keys[role]?keys[role].replaceAll('Cmd+','Command+'):undefined,registerAccelerator:!!keys[role]}
    return view
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(base.items.map(configured)))
}

export function desktopLocale(profile:string, initial?:Locale) {
  const file=join(profile,'language.json')
  const defaultLocale=resolveLocale(initial)
  let current=defaultLocale
  if(existsSync(file)) {
    try { current=resolveLocale(JSON.parse(readFileSync(file,'utf8'))) } catch {current='en'}
  }
  const keyFile=join(profile,'shortcuts.json')
  function checked(value:unknown){
    if(!value||typeof value!=='object')return {}
    return Object.fromEntries(Object.entries(value).filter(([k,v])=>menuKeyByRole.has(k)&&typeof v==='string'&&(v===''||/^(?:(?:Ctrl|Alt|Shift|Cmd)\+){0,4}(?:[A-Za-z0-9]+|[=+.,/;\[\]\\'`-])$/.test(v))))
  }
  let keys:Record<string,string>={}
  try{keys=checked(JSON.parse(readFileSync(keyFile,'utf8')))}catch{/* first launch */}
  installMenu(current,keys)
  return {keys(value:unknown){
    const next=checked(value)
    writeFileSync(keyFile+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(keyFile+'.tmp',keyFile);keys=next
    installMenu(current,keys)
  },defaultLocale,get value(){return current},set(value:unknown) {
    const choice=resolveLocale(value)
    writeFileSync(file+'.tmp',JSON.stringify(choice),{mode:0o600})
    renameSync(file+'.tmp',file)
    current=choice
    installMenu(choice,keys)
  }}
}

export function runMenuCommand(role:string,contents:WebContents){
 const leaves=(items:MenuItem[]):MenuItem[]=>items.flatMap(item=>item.submenu?leaves(item.submenu.items):[item])
 const item=leaves(Menu.getApplicationMenu()?.items??[]).find(item=>item.role?.toLowerCase()===role&&item.enabled)
 const window=BrowserWindow.fromWebContents(contents)
 if(item&&window)item.click({},window,contents)
}

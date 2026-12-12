import { Menu, type MenuItem, type MenuItemConstructorOptions } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveLocale, type Locale } from '@mirai/contracts'

const labels:Record<string,[string,string]> = {
  filemenu:['File','Arquivo'], editmenu:['Edit','Editar'], viewmenu:['View','Exibir'], window:['Window','Janela'],
  close:['Close Window','Fechar janela'], quit:[process.platform==='win32'?'Exit':'Quit','Sair'],
  undo:['Undo','Desfazer'], redo:['Redo','Refazer'], cut:['Cut','Recortar'], copy:['Copy','Copiar'], paste:['Paste','Colar'],
  pasteandmatchstyle:['Paste and Match Style','Colar ajustando ao estilo'], delete:['Delete','Excluir'], selectall:['Select All','Selecionar tudo'],
  reload:['Reload','Recarregar'], forcereload:['Force Reload','Forçar recarga'], toggledevtools:['Toggle Developer Tools','Alternar ferramentas do desenvolvedor'],
  resetzoom:['Actual Size','Tamanho real'], zoomin:['Zoom In','Aumentar zoom'], zoomout:['Zoom Out','Diminuir zoom'],
  togglefullscreen:['Toggle Full Screen','Alternar tela cheia'], minimize:['Minimize','Minimizar'], zoom:['Zoom','Zoom'],
  substitutionsmenu:['Substitutions','Substituições'], showsubstitutions:['Show Substitutions','Mostrar substituições'],
  togglesmartquotes:['Smart Quotes','Aspas inteligentes'], togglesmartdashes:['Smart Dashes','Travessões inteligentes'],
  toggletextreplacement:['Text Replacement','Substituição de texto'], speech:['Speech','Fala'],
  startspeaking:['Start Speaking','Começar a falar'], stopspeaking:['Stop Speaking','Parar de falar'],
}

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
  const base=Menu.buildFromTemplate([{role:'fileMenu'},{role:'editMenu'},{role:'viewMenu'},
    {id:'window',label:'Window',submenu:[{role:'minimize'},{role:'zoom'}]}])
  function item(source:MenuItem):MenuItemConstructorOptions {
    if(source.type==='separator')return {type:'separator'}
    const key=source.role?.toLowerCase() || source.id || source.label.toLowerCase()
    const label=labels[key]?.[language==='en'?0:1] ?? source.label
    return {id:source.id,role:source.role,label,type:source.type,registerAccelerator:source.registerAccelerator,
      ...(source.submenu && {submenu:source.submenu.items.map(item)})}
  }
  factory=Menu.buildFromTemplate(base.items.map(item))
  function configured(source:MenuItem):MenuItemConstructorOptions{
    const view=item(source),role=source.role?.toLowerCase()
    if(source.submenu)return {...view,submenu:source.submenu.items.map(configured)}
    if(role&&Object.hasOwn(keys,role))return {...view,accelerator:keys[role].replaceAll('Cmd+','Command+'),registerAccelerator:true}
    return view
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(base.items.map(configured)))
}

export function desktopLocale(profile:string, initial?:Locale) {
  const file=join(profile,'language.json')
  let current=resolveLocale(initial)
  if(existsSync(file)) {
    try { current=resolveLocale(JSON.parse(readFileSync(file,'utf8'))) } catch {current='en'}
  }
  const keyFile=join(profile,'shortcuts.json')
  function checked(value:unknown){
    if(!value||typeof value!=='object')return {}
    return Object.fromEntries(Object.entries(value).filter(([k,v])=>Object.hasOwn(labels,k)&&typeof v==='string'&&/^(?:(?:Ctrl|Alt|Shift|Cmd)\+){0,4}(?:[A-Za-z0-9]+|[=+.,/;\[\]\\'`-])$/.test(v)))
  }
  let keys:Record<string,string>={}
  try{keys=checked(JSON.parse(readFileSync(keyFile,'utf8')))}catch{/* first launch */}
  installMenu(current,keys)
  return {keys(value:unknown){
    const next=checked(value)
    writeFileSync(keyFile+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(keyFile+'.tmp',keyFile);keys=next
    installMenu(current,keys)
  },get value(){return current},set(value:unknown) {
    const choice=resolveLocale(value)
    writeFileSync(file+'.tmp',JSON.stringify(choice),{mode:0o600})
    renameSync(file+'.tmp',file)
    current=choice
    installMenu(choice,keys)
  }}
}
